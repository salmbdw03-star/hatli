import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuditService } from './audit.service';
import { JwtAuthGuard, RolesGuard } from './guards';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({ secret: cfg.getOrThrow<string>('JWT_SECRET') }),
    }),
  ],
  providers: [AuditService, JwtAuthGuard, RolesGuard],
  exports: [AuditService, JwtAuthGuard, RolesGuard, JwtModule],
})
export class CommonModule {}
