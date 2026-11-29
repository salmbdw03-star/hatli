import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtPayload } from '../common/auth.types';
import { PrismaService } from '../prisma/prisma.service';

const ACTIVE = ['HEADING_TO_PICKUP', 'PICKED_UP'] as const;

/**
 * بث مباشر لموقع المندوب. المسار تحت /api حتى يمر عبر نفس عنوان الموقع (Next ثم Nginx).
 * لا يستقبل أي شيء من المتصفح: المندوب يرسل موقعه عبر POST /driver/location كالمعتاد، والخادم يبثه هنا.
 */
@Injectable()
@WebSocketGateway({ path: '/api/socket.io' })
export class LiveGateway implements OnGatewayConnection {
  private readonly log = new Logger('Live');
  @WebSocketServer() server: Server;

  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService) {}

  async handleConnection(client: Socket) {
    try {
      const token = (client.handshake.auth as { token?: string } | undefined)?.token;
      if (!token) throw new Error('no token');
      const p = await this.jwt.verifyAsync<JwtPayload>(token);
      const u = await this.prisma.user.findUnique({ where: { id: p.sub }, select: { id: true, role: true, status: true, tokenVersion: true } });
      if (!u || u.status !== 'ACTIVE' || u.tokenVersion !== p.tv) throw new Error('bad session');
      void client.join(`user:${u.id}`);
      if (u.role === 'ADMIN') void client.join('admins');
    } catch {
      client.disconnect(true);
    }
  }

  /** تُستدعى بعد حفظ موقع المندوب. لا ترمي أخطاء أبداً حتى لا تعطل الطلب الأصلي */
  async driverMoved(driverId: string, lat: number, lng: number) {
    try {
      if (!this.server) return;
      this.server.to('admins').emit('driver:location', { driverId, lat, lng });
      const trips = await this.prisma.trip.findMany({
        where: { driverId, status: { in: [...ACTIVE] } },
        select: { id: true, order: { select: { companyId: true } } },
      });
      for (const t of trips) {
        this.server.to(`user:${t.order.companyId}`).emit('driver:location', { tripId: t.id, driverId, lat, lng });
      }
    } catch (e) {
      this.log.warn(`تعذر بث الموقع: ${(e as Error).message}`);
    }
  }
}
