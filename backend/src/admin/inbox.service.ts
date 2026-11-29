import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const KINDS = ['TRIP_PROBLEM', 'SUPPORT_MESSAGE'];
const DONE_KEY = 'INBOX_DONE';

/**
 * صندوق الأدمن: بلاغات الشركات ورسائل الدعم من المناديب والشركات.
 * تُقرأ من سجل العمليات، وحالة «تم الحل» تُحفظ في إعداد منفصل (بدون تغيير قاعدة البيانات).
 */
@Injectable()
export class InboxService {
  constructor(private readonly prisma: PrismaService) {}

  private async doneIds(): Promise<string[]> {
    const row = await this.prisma.setting.findUnique({ where: { key: DONE_KEY } });
    return Array.isArray(row?.value) ? (row!.value as unknown as string[]) : [];
  }

  private async saveDone(ids: string[]) {
    const value = ids.slice(-1000) as any;
    await this.prisma.setting.upsert({ where: { key: DONE_KEY }, create: { key: DONE_KEY, value }, update: { value } });
  }

  async list(status: 'open' | 'done') {
    const [rows, done] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { action: { in: KINDS } }, orderBy: { createdAt: 'desc' }, take: 300,
        include: { actor: { select: { id: true, name: true, phone: true, role: true } } },
      }),
      this.doneIds(),
    ]);
    const doneSet = new Set(done);
    const items = rows.filter((r) => (status === 'done' ? doneSet.has(r.id) : !doneSet.has(r.id)));
    const tripIds = items.filter((r) => r.targetType === 'Trip' && r.targetId).map((r) => r.targetId as string);
    const trips = tripIds.length
      ? await this.prisma.trip.findMany({
          where: { id: { in: tripIds } },
          select: { id: true, pickupText: true, dropText: true, status: true, driver: { select: { name: true, phone: true } }, order: { select: { company: { select: { name: true, phone: true } } } } },
        })
      : [];
    const byId = new Map(trips.map((t) => [t.id, t]));
    return items.map((r) => {
      const m = (r.meta ?? {}) as Record<string, unknown>;
      const t = r.targetId ? byId.get(r.targetId) : undefined;
      return {
        id: r.id, kind: r.action, createdAt: r.createdAt,
        from: r.actor, reason: (m.reason as string) ?? null, text: (m.text as string) ?? (m.note as string) ?? null,
        trip: t ? { id: t.id, pickupText: t.pickupText, dropText: t.dropText, status: t.status, driver: t.driver, company: t.order.company } : null,
      };
    });
  }

  async count(): Promise<number> {
    const [total, done] = await Promise.all([
      this.prisma.auditLog.findMany({ where: { action: { in: KINDS } }, orderBy: { createdAt: 'desc' }, take: 300, select: { id: true } }),
      this.doneIds(),
    ]);
    const doneSet = new Set(done);
    return total.filter((r) => !doneSet.has(r.id)).length;
  }

  async setDone(id: string, done: boolean) {
    const ids = await this.doneIds();
    const next = done ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((x) => x !== id);
    await this.saveDone(next);
    return { ok: true };
  }
}
