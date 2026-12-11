import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsIn, IsOptional, IsString, MaxLength, Matches } from 'class-validator';
import { AuthUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { WalletService } from '../wallet/wallet.service';
import { OrdersService } from './orders.service';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

export class SettleDto {
  @IsString() @Matches(/^\d+(\.\d{1,3})?$/, { message: 'المبلغ غير صالح' }) amount: string;
  @IsIn(['CASH', 'OFFSET']) method: 'CASH' | 'OFFSET';
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class PayoutDto {
  @IsString() @Matches(/^\d+(\.\d{1,3})?$/, { message: 'المبلغ غير صالح' }) amount: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

/** عهدة المندوبين: قيمة توصيل استلموها نقداً من الطرف الثاني وهي مستحقة للشركة. منفصلة تماماً عن أرباحهم */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class CustodyController {
  constructor(private readonly prisma: PrismaService, private readonly wallet: WalletService, private readonly orders: OrdersService) {}

  @Get('custody')
  async list() {
    const rows = await this.prisma.cashCustody.groupBy({ by: ['driverId'], _sum: { amount: true, settledAmount: true }, _count: true });
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.driverId) } }, select: { id: true, name: true, phone: true } });
    const out = rows.map((r) => {
      const u = users.find((x) => x.id === r.driverId);
      const total = D(r._sum.amount ?? 0), settled = D(r._sum.settledAmount ?? 0);
      return { driverId: r.driverId, name: u?.name, phone: u?.phone, total: total.toString(), settled: settled.toString(), remaining: total.minus(settled).toString(), trips: r._count };
    });
    out.sort((a, b) => Number(b.remaining) - Number(a.remaining));
    return { drivers: out, totalRemaining: out.reduce((s, x) => s.plus(x.remaining), D(0)).toString() };
  }

  @Get('custody/:driverId')
  async one(@Param('driverId', ParseUUIDPipe) driverId: string) {
    const [items, settlements, wallet] = await Promise.all([
      this.prisma.cashCustody.findMany({ where: { driverId }, orderBy: { createdAt: 'desc' }, take: 200, include: { trip: { select: { sequence: true, pickupText: true, dropText: true, recipientName: true, recipientPhone: true } } } }),
      this.prisma.custodySettlement.findMany({ where: { driverId }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.wallet.findUnique({ where: { userId: driverId }, select: { balance: true } }),
    ]);
    const all = await this.prisma.cashCustody.aggregate({ where: { driverId }, _sum: { amount: true, settledAmount: true } });
    const remaining = D(all._sum.amount ?? 0).minus(all._sum.settledAmount ?? 0);
    return {
      remaining: remaining.toString(), earnings: wallet?.balance.toString() ?? '0',
      items: items.map((c) => ({ id: c.id, orderId: c.orderId, tripId: c.tripId, label: `O${c.trip.sequence}`, from: c.trip.pickupText, to: c.trip.dropText, recipientName: c.trip.recipientName, recipientPhone: c.trip.recipientPhone, amount: c.amount.toString(), settled: c.settledAmount.toString(), createdAt: c.createdAt })),
      settlements: settlements.map((s) => ({ id: s.id, amount: s.amount.toString(), method: s.method, note: s.note, createdAt: s.createdAt })),
    };
  }

  /** تسوية العهدة: تسليم نقدي، أو مقاصة من أرباح المندوب بقرار صريح من الأدمن. تُخصم من أقدم عهدة أولاً */
  @Post('custody/:driverId/settle')
  async settle(@CurrentUser() me: AuthUser, @Param('driverId', ParseUUIDPipe) driverId: string, @Body() dto: SettleDto) {
    const amount = D(dto.amount);
    if (amount.lte(0)) throw new BadRequestException('أدخل مبلغاً أكبر من صفر');
    return this.prisma.$transaction(async (tx) => {
      // قفل محفظة المندوب يمنع تسويتين متزامنتين
      const w = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Wallet" WHERE "userId" = ${driverId} FOR UPDATE`;
      if (w.length === 0) throw new NotFoundException('المندوب غير موجود');
      const open = await tx.cashCustody.findMany({ where: { driverId }, orderBy: { createdAt: 'asc' } });
      const remaining = open.reduce((s, c) => s.plus(c.amount).minus(c.settledAmount), D(0));
      if (amount.gt(remaining)) throw new BadRequestException(`المبلغ أكبر من العهدة المتبقية (${remaining.toString()} د.ل)`);
      let left = amount;
      for (const c of open) {
        if (left.lte(0)) break;
        const room = c.amount.minus(c.settledAmount);
        if (room.lte(0)) continue;
        const take = Prisma.Decimal.min(room, left);
        await tx.cashCustody.update({ where: { id: c.id }, data: { settledAmount: { increment: take } } });
        left = left.minus(take);
      }
      if (dto.method === 'OFFSET') {
        // يرفض إن كانت أرباح المندوب لا تكفي (لا رصيد سالب)
        await this.wallet.applyEntry(tx, driverId, amount.neg(), 'CUSTODY_OFFSET', dto.note?.trim() || 'مقاصة عهدة من الأرباح', { createdById: me.id });
      }
      const s = await tx.custodySettlement.create({ data: { driverId, amount, method: dto.method, note: dto.note?.trim() || null, createdById: me.id } });
      await tx.auditLog.create({ data: { actorId: me.id, action: 'CUSTODY_SETTLE', targetType: 'User', targetId: driverId, meta: { amount: amount.toString(), method: dto.method } } });
      return { ok: true, id: s.id, remaining: remaining.minus(amount).toString() };
    });
  }

  /** مستحقات المتاجر من هاتلي (قيمة بضاعة حُصّلت نيابةً عنهم) */
  @Get('dues')
  async duesList() {
    const rows = await this.prisma.duesEntry.groupBy({ by: ['companyId'], _sum: { amount: true } });
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.companyId) } }, select: { id: true, name: true, phone: true } });
    const out = rows.map((r) => {
      const u = users.find((x) => x.id === r.companyId);
      return { companyId: r.companyId, name: u?.name, phone: u?.phone, balance: D(r._sum.amount ?? 0).toString() };
    }).filter((r) => Number(r.balance) > 0).sort((a, b) => Number(b.balance) - Number(a.balance));
    return { companies: out, total: out.reduce((s, x) => s.plus(x.balance), D(0)).toString() };
  }

  @Get('dues/:companyId')
  async duesOne(@Param('companyId', ParseUUIDPipe) companyId: string) {
    const [agg, entries] = await Promise.all([
      this.prisma.duesEntry.aggregate({ where: { companyId }, _sum: { amount: true } }),
      this.prisma.duesEntry.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    return { balance: (agg._sum.amount ?? 0).toString(), entries: entries.map((e) => ({ id: e.id, kind: e.kind, amount: e.amount.toString(), note: e.note, createdAt: e.createdAt })) };
  }

  /** تسليم المستحقات للمتجر (أو جزء منها): تُخصم من مستحقاته ويُسجَّل في السجل */
  @Post('dues/:companyId/payout')
  async payout(@CurrentUser() me: AuthUser, @Param('companyId', ParseUUIDPipe) companyId: string, @Body() dto: PayoutDto) {
    const amount = D(dto.amount);
    if (amount.lte(0)) throw new BadRequestException('أدخل مبلغاً أكبر من صفر');
    return this.prisma.$transaction(async (tx) => {
      const w = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Wallet" WHERE "userId" = ${companyId} FOR UPDATE`;
      if (w.length === 0) throw new NotFoundException('المتجر غير موجود');
      const agg = await tx.duesEntry.aggregate({ where: { companyId }, _sum: { amount: true } });
      const balance = D(agg._sum.amount ?? 0);
      if (amount.gt(balance)) throw new BadRequestException(`المبلغ أكبر من المستحقات (${balance.toString()} د.ل)`);
      await tx.duesEntry.create({ data: { companyId, kind: 'PAYOUT', amount: amount.neg(), note: dto.note?.trim() || 'تسليم مستحقات للمتجر', createdById: me.id } });
      await tx.auditLog.create({ data: { actorId: me.id, action: 'DUES_PAYOUT', targetType: 'User', targetId: companyId, meta: { amount: amount.toString() } } });
      return { ok: true, balance: balance.minus(amount).toString() };
    });
  }

  @Post('trips/:id/sponsor')
  sponsor(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.sponsorTrip(id, me.id);
  }

  /** تقرير التوصيل على حساب هاتلي: التكلفة تُعرض هنا فقط ولا تنزّل رصيد الأدمن */
  @Get('reports/sponsored')
  async sponsored() {
    const trips = await this.prisma.trip.findMany({
      where: { sponsored: true }, orderBy: { sponsoredAt: 'desc' }, take: 300,
      include: { order: { include: { company: { select: { name: true } } } }, driver: { select: { name: true } } },
    });
    const total = trips.reduce((s, t) => s.plus(t.price), D(0));
    return {
      total: total.toString(), count: trips.length,
      trips: trips.map((t) => ({ id: t.id, orderId: t.orderId, label: `O${t.sequence}`, company: t.order.company.name, driver: t.driver?.name ?? null, status: t.status, price: t.price.toString(), from: t.pickupText, to: t.dropText, sponsoredAt: t.sponsoredAt })),
    };
  }
}
