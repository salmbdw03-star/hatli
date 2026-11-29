import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const CHECK_EVERY_MS = 60 * 60 * 1000; // كل ساعة

/**
 * الاشتراك الشهري للشركات (مطفأ افتراضياً من الإعدادات).
 * مرة كل دورة شهرية نخصم من رصيد الشركة وننقل المبلغ لمحفظة الأدمن.
 * إن لم يكفِ الرصيد يُسجَّل دَيناً يُسدَّد من أول شحن قادم.
 * الدورة تبدأ في «يوم الخصم» من كل شهر، وكل شركة تُحاسَب مرة واحدة في الدورة.
 */
@Injectable()
export class MonthlyFeeService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('MonthlyFee');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly wallet: WalletService,
    private readonly push: PushService,
  ) {}

  onModuleInit() {
    setTimeout(() => void this.run(), 15_000);
    this.timer = setInterval(() => void this.run(), CHECK_EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** بداية الدورة الحالية: يوم الخصم من هذا الشهر إن حان، وإلا من الشهر السابق */
  cycleStart(day: number, now = new Date()): Date {
    const d = Math.min(Math.max(Math.floor(day), 1), 28);
    const y = now.getFullYear();
    const m = now.getMonth();
    return now.getDate() >= d ? new Date(y, m, d) : new Date(y, m - 1, d);
  }

  async run() {
    if (this.running) return;
    this.running = true;
    try {
      const cfg = await this.settings.get('MONTHLY_FEE');
      if (!cfg.enabled || !(Number(cfg.amount) > 0)) return;
      const fee = D(cfg.amount);
      const start = this.cycleStart(cfg.day);

      const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true } });
      if (!admin) return;
      const companies = await this.prisma.user.findMany({
        where: { role: 'COMPANY', status: 'ACTIVE', createdAt: { lt: start } },
        select: { id: true, name: true, wallet: { select: { id: true } } },
      });

      for (const c of companies) {
        if (!c.wallet) continue;
        try {
          await this.chargeOne(c.id, c.name, c.wallet.id, admin.id, fee, start);
        } catch (e) {
          this.log.error(`${c.name}: ${(e as Error).message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async chargeOne(companyId: string, name: string, walletId: string, adminId: string, fee: Prisma.Decimal, start: Date) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      // قفل صف المحفظة ثم فحص: هل حوسبت الشركة في هذه الدورة؟
      const rows = await tx.$queryRaw<{ balance: Prisma.Decimal }[]>`SELECT "balance" FROM "Wallet" WHERE "id" = ${walletId} FOR UPDATE`;
      const done = await tx.ledgerEntry.count({ where: { walletId, type: 'MONTHLY_FEE', createdAt: { gte: start } } });
      if (done > 0) return null;

      if (D(rows[0].balance).gte(fee)) {
        await this.wallet.applyEntry(tx, companyId, fee.neg(), 'MONTHLY_FEE', 'اشتراك شهري');
        await this.wallet.applyEntry(tx, adminId, fee, 'MONTHLY_FEE', `اشتراك شهري — ${name}`);
        return 'paid' as const;
      }
      // الرصيد لا يكفي: نسجله دَيناً، وسطر بصفر يوضح السبب ويمنع التكرار في نفس الدورة
      await tx.wallet.update({ where: { id: walletId }, data: { debt: { increment: fee } } });
      await this.wallet.applyEntry(tx, companyId, D(0), 'MONTHLY_FEE', `اشتراك شهري ${fee.toString()} د.ل غير مسدد (الرصيد لا يكفي)، سُجّل دَيناً`);
      return 'debt' as const;
    });

    if (outcome === 'paid') {
      void this.push.notify(companyId, { title: 'الاشتراك الشهري', body: `خُصم ${fee.toString()} د.ل من رصيدك.`, url: '/company/wallet', tag: 'fee' });
    } else if (outcome === 'debt') {
      void this.push.notify(companyId, { title: 'اشتراك شهري مستحق', body: 'رصيدك لا يكفي. شحّن المحفظة ليُسدَّد الاشتراك.', url: '/company/wallet', tag: 'fee' });
    }
  }
}
