import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsString, IsUrl, Length, MaxLength, ValidateNested } from 'class-validator';
import { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/guards';
import { PushService } from './push.service';

class KeysDto {
  @IsString() @Length(10, 200) p256dh: string;
  @IsString() @Length(10, 100) auth: string;
}

class SubscribeDto {
  @IsString() @MaxLength(1000) @IsUrl({ protocols: ['https'], require_protocol: true, require_tld: false }) endpoint: string;
  @ValidateNested() @Type(() => KeysDto) keys: KeysDto;
}

class UnsubscribeDto {
  @IsString() @MaxLength(1000) endpoint: string;
}

@Controller('me/push')
@UseGuards(JwtAuthGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  /** المفتاح العام لتسجيل الجهاز. null يعني أن الإشعارات غير مفعّلة على الخادم */
  @Get('key')
  key() {
    return { publicKey: this.push.publicKey };
  }

  @Post('subscribe')
  async subscribe(@CurrentUser() me: AuthUser, @Body() dto: SubscribeDto) {
    await this.push.subscribe(me.id, { endpoint: dto.endpoint, p256dh: dto.keys.p256dh, auth: dto.keys.auth });
    return { ok: true };
  }

  @Post('unsubscribe')
  async unsubscribe(@CurrentUser() me: AuthUser, @Body() dto: UnsubscribeDto) {
    await this.push.unsubscribe(me.id, dto.endpoint);
    return { ok: true };
  }
}
