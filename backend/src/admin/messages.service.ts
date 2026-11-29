import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../common/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { SendMessageDto } from './admin.dto';

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly push: PushService) {}

  /** يحفظ الرسالة ويوزعها على صناديق المستلمين. الإشعار الخارجي (Web Push) يُربط في مرحلة الإشعارات */
  async send(adminId: string, dto: SendMessageDto) {
    let recipients: { id: string }[];
    if (dto.audience === 'SINGLE') {
      const u = await this.prisma.user.findFirst({ where: { id: dto.userId, role: { in: ['DRIVER', 'COMPANY'] } } });
      if (!u) throw new NotFoundException('المستلم غير موجود');
      recipients = [{ id: u.id }];
    } else {
      recipients = await this.prisma.user.findMany({
        where: { role: dto.audience === 'ALL_DRIVERS' ? 'DRIVER' : 'COMPANY', status: 'ACTIVE' },
        select: { id: true },
      });
    }
    if (recipients.length === 0) throw new BadRequestException('لا يوجد مستلمون');

    const message = await this.prisma.message.create({
      data: {
        senderId: adminId, audience: dto.audience, title: dto.title?.trim() || null, body: dto.body.trim(),
        receipts: { create: recipients.map((r) => ({ userId: r.id })) },
      },
    });
    await this.audit.log(adminId, 'MESSAGE_SENT', { type: 'Message', id: message.id }, { audience: dto.audience, count: recipients.length });
    void this.push.notify(recipients.map((r) => r.id), {
      title: dto.title?.trim() || 'رسالة من الإدارة', body: dto.body.trim().slice(0, 140), url: dto.audience === 'ALL_COMPANIES' ? '/company/messages' : '/driver/messages', tag: 'msg',
    });
    return { id: message.id, recipients: recipients.length };
  }

  sent(take = 50) {
    return this.prisma.message.findMany({
      orderBy: { createdAt: 'desc' }, take: Math.min(take, 200),
      include: { _count: { select: { receipts: true } } },
    });
  }
}
