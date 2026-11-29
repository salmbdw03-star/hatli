import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { LedgerType, Prisma } from '@prisma/client';
import { AuditService } from '../common/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

/** الشركاء الذين يحق لهم سحب الأرباح */
export const PARTNERS: Record<string, string> = { IBRAHIM: 'إبراهيم الجروشي', SALEM: 'سالم الفرجاني' };

interface EntryExtras {
  createdById?: string;
  orderId?: string;
  tripId?: string;
}

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * عملية واحدة على محفظة: تقفل الصف، تحدّث الرصيد، وتكتب سطراً في السجل.
   * السجل لا يُعدَّل ولا يُحذف أبداً، والتصحيح يتم بعملية معاكسة.
   */
  async applyEntry(
    tx: Prisma.TransactionClient,
    userId: string,
    delta: Prisma.Decimal,
    type: LedgerType,
    note: string,
    extras: EntryExtras = {},
  ): Promise<Prisma.Decimal> {
    const rows = await tx.$queryRaw<{ id: string; balance: Prisma.Decimal }[]>`
      SELECT "id", "balance" FROM "Wallet" WHERE "userId" = ${userId} FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('المحفظة غير موجودة');
    const wallet = rows[0];
    const next = D(wallet.balance).plus(delta);
    if (next.isNegative()) throw new BadRequestException('الرصيد غير كافٍ');
    await tx.wallet.update({ where: { id: wallet.id }, data: { balance: next } });
    await tx.ledgerEntry.create({
      data: { walletId: wallet.id, type, amount: delta, balanceAfter: next, note, ...extras },
    });
    return next;
  }

  private parseAmount(raw: string): Prisma.Decimal {
    let amount: Prisma.Decimal;
    try { amount = D(raw); } catch { throw new BadRequestException('المبلغ غير صالح'); }
    if (!amount.isFinite() || amount.lte(0) || amount.gt(1_000_000)) throw new BadRequestException('المبلغ غير صالح');
    return amount;
  }

  /** شحن رصيد شركة من الأدمن. إن وُجد دين اشتراك شهري يُخصم أولاً بعد الشحن */
  async topUp(adminId: string, companyId: string, rawAmount: string, note?: string) {
    const amount = this.parseAmount(rawAmount);
    const min = D(await this.settings.get('MIN_TOPUP'));
    if (amount.lt(min)) throw new BadRequestException(`أقل مبلغ للشحن ${min.toString()} دينار`);

    const company = await this.prisma.user.findFirst({ where: { id: companyId, role: 'COMPANY' } });
    if (!company) throw new NotFoundException('الشركة غير موجودة');

    return this.prisma.$transaction(async (tx) => {
      let balance = await this.applyEntry(tx, companyId, amount, 'TOPUP', note?.trim() || 'شحن رصيد', { createdById: adminId });
      const wallet = await tx.wallet.findUnique({ where: { userId: companyId } });
      if (wallet.debt.gt(0)) {
        const pay = Prisma.Decimal.min(wallet.debt, balance);
        if (pay.gt(0)) {
          balance = await this.applyEntry(tx, companyId, pay.neg(), 'DEBT_SETTLEMENT', 'سداد اشتراك شهري متأخر', { createdById: adminId });
          await this.applyEntry(tx, adminId, pay, 'MONTHLY_FEE', `اشتراك شهري متأخر — ${company.name}`, { createdById: adminId });
          await tx.wallet.update({ where: { userId: companyId }, data: { debt: wallet.debt.minus(pay) } });
        }
      }
      await this.audit.log(adminId, 'WALLET_TOPUP', { type: 'User', id: companyId }, { amount: amount.toString() }, tx);
      return { balance: balance.toString() };
    });
  }

  /** تسجيل سحب نقدي لمندوب: يُمنع إن كان المبلغ أكبر من رصيده */
  async withdraw(adminId: string, driverId: string, rawAmount: string, note?: string) {
    const amount = this.parseAmount(rawAmount);
    const driver = await this.prisma.user.findFirst({ where: { id: driverId, role: 'DRIVER' } });
    if (!driver) throw new NotFoundException('المندوب غير موجود');

    return this.prisma.$transaction(async (tx) => {
      const balance = await this.applyEntry(tx, driverId, amount.neg(), 'PAYOUT', note?.trim() || 'سحب نقدي', { createdById: adminId });
      await this.audit.log(adminId, 'DRIVER_PAYOUT', { type: 'User', id: driverId }, { amount: amount.toString() }, tx);
      return { balance: balance.toString() };
    });
  }

  /**
   * تسجيل سحب أرباح من محفظة الأدمن، باسم الشريك الذي سحب.
   * يُسجَّل كتسوية سالبة (بدون تغيير قاعدة البيانات)، والاسم في الملاحظة وفي سجل العمليات. يُمنع لو أكبر من الرصيد.
   */
  async withdrawProfit(adminId: string, partner: string, rawAmount: string, note?: string) {
    const name = PARTNERS[partner];
    if (!name) throw new BadRequestException('اختر اسم الشخص الذي سحب');
    const amount = this.parseAmount(rawAmount);
    return this.prisma.$transaction(async (tx) => {
      const text = `سحب أرباح — ${name}${note?.trim() ? ` (${note.trim()})` : ''}`;
      const balance = await this.applyEntry(tx, adminId, amount.neg(), 'ADJUSTMENT', text, { createdById: adminId });
      await this.audit.log(adminId, 'PROFIT_WITHDRAW', { type: 'User', id: adminId }, { amount: amount.toString(), partner: name }, tx);
      return { balance: balance.toString() };
    });
  }

  /** كشف الحساب: كل سطر فيه السبب والتاريخ والمبلغ والرصيد بعده */
  async statement(userId: string, take = 50, cursor?: string) {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new NotFoundException('المحفظة غير موجودة');
    const entries = await this.prisma.ledgerEntry.findMany({
      where: { walletId: wallet.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(take, 1), 200) + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const limit = Math.min(Math.max(take, 1), 200);
    const hasMore = entries.length > limit;
    const page = hasMore ? entries.slice(0, limit) : entries;
    return {
      balance: wallet.balance.toString(),
      reserved: wallet.reserved.toString(),
      debt: wallet.debt.toString(),
      entries: page.map((e) => ({
        id: e.id, type: e.type, amount: e.amount.toString(), balanceAfter: e.balanceAfter.toString(),
        note: e.note, createdAt: e.createdAt,
      })),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }
}
