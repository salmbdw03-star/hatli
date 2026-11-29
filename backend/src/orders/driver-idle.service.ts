import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { ACTIVE_TRIP } from './orders.service';

const IDLE_MS = 90 * 60_000; // ساعة ونص بدون أي إشارة موقع
const CHECK_EVERY_MS = 5 * 60_000;

/**
 * إغلاق زر «متاح» تلقائياً للمندوب الذي خرج من التطبيق ساعة ونصف.
 * نعتمد على آخر وقت وصلنا فيه موقعه (التطبيق يرسله وهو مفتوح).
 * لا نمس أي مندوب عنده مشوار جارٍ، لأنه ممكن يستعمل ملاحة خارجية ويكون التطبيق في الخلفية.
 */
@Injectable()
export class DriverIdleService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('DriverIdle');
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService, private readonly push: PushService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.run(), CHECK_EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run() {
    try {
      const cutoff = new Date(Date.now() - IDLE_MS);
      const idle = await this.prisma.driverProfile.findMany({
        where: {
          isAvailable: true,
          locationUpdatedAt: { lt: cutoff },
          user: { trips: { none: { status: { in: ACTIVE_TRIP } } } },
        },
        select: { userId: true },
      });
      if (idle.length === 0) return;
      const ids = idle.map((d) => d.userId);
      await this.prisma.driverProfile.updateMany({ where: { userId: { in: ids } }, data: { isAvailable: false } });
      this.log.log(`أُغلق «متاح» تلقائياً لـ ${ids.length} مندوب`);
      void this.push.notify(ids, {
        title: 'تم إيقاف استقبال الطلبات',
        body: 'خرجت من التطبيق لمدة طويلة، فأغلقنا زر «متاح» تلقائياً. افتح التطبيق وفعّله عند جاهزيتك.',
        url: '/driver',
      });
    } catch (e) {
      this.log.error(`تعذر فحص المناديب الخاملين: ${(e as Error).message}`);
    }
  }
}
