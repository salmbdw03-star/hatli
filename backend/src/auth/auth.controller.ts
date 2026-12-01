import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/guards';
import { ChangePhoneDto, ChangeSecretDto, LoginDto } from './auth.dto';
import { SettingsService } from '../settings/settings.service';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly settings: SettingsService) {}

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.phone, dto.secret);
  }

  /** رقم الدعم الظاهر في صفحة الدخول (عام، بدون تسجيل دخول). يتغير من إعدادات الأدمن */
  @Get('support')
  async support() {
    return { phone: String((await this.settings.get('SUPPORT_PHONE')) ?? '') };
  }

  /** أسعار التوصيل لصفحة التعريف العامة (بدون تسجيل دخول). تتغير مع إعدادات الأدمن */
  @Get('pricing')
  async pricing() {
    const p = await this.settings.get('PRICING');
    return { tiers: p.tiers, perExtraKm: p.perExtraKm };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Post('change-secret')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  changeSecret(@CurrentUser() user: AuthUser, @Body() dto: ChangeSecretDto) {
    return this.auth.changeSecret(user.id, dto.current, dto.next);
  }

  @Post('change-phone')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  changePhone(@CurrentUser() user: AuthUser, @Body() dto: ChangePhoneDto) {
    return this.auth.changePhone(user.id, dto.current, dto.phone);
  }
}
