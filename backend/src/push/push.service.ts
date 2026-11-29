import { Injectable, Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  /** عاجل: يهتز الجهاز ويبقى الإشعار حتى يلمسه المستخدم (طلب جديد للمندوب) */
  urgent?: boolean;
}

/**
 * إرسال الإشعارات الخارجية. إن لم تُضبط مفاتيح VAPID يبقى النظام يعمل بدون إشعارات.
 * أي فشل في الإرسال لا يوقف العملية الأساسية أبداً.
 */
@Injectable()
export class PushService {
  private readonly log = new Logger('Push');
  readonly enabled: boolean;
  readonly publicKey: string | null;

  constructor(private readonly prisma: PrismaService) {
    const pub = process.env.VAPID_PUBLIC_KEY?.trim();
    const priv = process.env.VAPID_PRIVATE_KEY?.trim();
    let ok = !!pub && !!priv;
    if (ok) {
      // نقبل البريد مكتوباً بدون mailto: ونضيفها له، وإن فشل الإعداد نوقف الإشعارات فقط ولا نوقف الخادم
      let subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@example.com';
      if (/^[^\s@:]+@[^\s@:]+$/.test(subject)) subject = `mailto:${subject}`;
      try {
        webpush.setVapidDetails(subject, pub!, priv!);
      } catch (e) {
        ok = false;
        this.log.error(`إعداد VAPID غير صحيح، الإشعارات الخارجية متوقفة: ${(e as Error).message}`);
      }
    } else {
      this.log.warn('مفاتيح VAPID غير مضبوطة: الإشعارات الخارجية متوقفة');
    }
    this.enabled = ok;
    this.publicKey = ok ? pub! : null;
  }

  async subscribe(userId: string, sub: { endpoint: string; p256dh: string; auth: string }) {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      create: { userId, ...sub },
      update: { userId, p256dh: sub.p256dh, auth: sub.auth },
    });
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  /** يرسل لكل أجهزة المستخدم، ولا يرمي أخطاء */
  async notify(userIds: string | string[], payload: PushPayload): Promise<void> {
    if (!this.enabled) return;
    const ids = Array.isArray(userIds) ? userIds : [userIds];
    if (ids.length === 0) return;
    try {
      const subs = await this.prisma.pushSubscription.findMany({ where: { userId: { in: ids } } });
      const body = JSON.stringify(payload);
      await Promise.all(subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body,
            { TTL: payload.urgent ? 30 : 3600, urgency: payload.urgent ? 'high' : 'normal' },
          );
        } catch (e: any) {
          // الاشتراك انتهى أو أُلغي من الجهاز
          if (e?.statusCode === 404 || e?.statusCode === 410) {
            await this.prisma.pushSubscription.deleteMany({ where: { endpoint: s.endpoint } });
          } else {
            this.log.warn(`فشل إرسال إشعار: ${e?.statusCode ?? e?.message}`);
          }
        }
      }));
    } catch (e) {
      this.log.warn(`push: ${(e as Error).message}`);
    }
  }

  /** لكل الأدمن (تنبيه مشوار بلا مندوب) */
  async notifyAdmins(payload: PushPayload) {
    const admins = await this.prisma.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
    await this.notify(admins.map((a) => a.id), payload);
  }
}
