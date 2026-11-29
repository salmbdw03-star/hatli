import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  log(
    actorId: string,
    action: string,
    target?: { type?: string; id?: string },
    meta?: Prisma.InputJsonValue,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    return db.auditLog.create({
      data: { actorId, action, targetType: target?.type, targetId: target?.id, meta },
    });
  }
}
