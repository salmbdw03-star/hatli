import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { AuthUser } from '../common/auth.types';
import { CurrentUser, Roles } from '../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';
import { ProfileService } from '../me/profile.service';
import { PhotoDto } from '../me/me.controller';
import { AccountsService } from './accounts.service';
import {
  CreateCompanyDto, CreateDriverDto, KnownPlaceDto, MoneyDto, SendMessageDto, SetStatusDto, SettingDto, UpdateUserDto, ProfitWithdrawDto } from './admin.dto';
import { InboxService } from './inbox.service';
import { MessagesService } from './messages.service';
import { randomUUID } from 'crypto';

export interface KnownPlace { id: string; name: string; lat: number; lng: number }

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly wallet: WalletService,
    private readonly settings: SettingsService,
    private readonly messages: MessagesService,
    private readonly prisma: PrismaService,
    private readonly profile: ProfileService,
    private readonly inbox: InboxService,
  ) {}

  @Post('users/:id/photo')
  setUserPhoto(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PhotoDto) {
    return this.profile.savePhoto(id, dto.image);
  }

  // ----- الرئيسية: محفظة الأدمن أولاً -----
  @Get('overview')
  async overview(@CurrentUser() me: AuthUser) {
    const [wallet, drivers, companies, availableDrivers] = await Promise.all([
      this.wallet.statement(me.id, 5),
      this.prisma.user.count({ where: { role: 'DRIVER' } }),
      this.prisma.user.count({ where: { role: 'COMPANY' } }),
      this.prisma.driverProfile.count({ where: { isAvailable: true } }),
    ]);
    return { wallet, drivers, companies, availableDrivers };
  }

  /** تسجيل سحب أرباح من محفظة الأدمن باسم الشريك */
  @Post('wallet/profit-withdraw')
  @HttpCode(200)
  profitWithdraw(@CurrentUser() me: AuthUser, @Body() dto: ProfitWithdrawDto) {
    return this.wallet.withdrawProfit(me.id, dto.partner, dto.amount, dto.note);
  }

  @Get('wallet')
  myWallet(@CurrentUser() me: AuthUser, @Query('cursor') cursor?: string) {
    return this.wallet.statement(me.id, 50, cursor);
  }

  // ----- المندوبون -----
  @Get('drivers')
  drivers(@Query('q') q?: string, @Query('status') status?: string) {
    return this.accounts.list('DRIVER', q, status);
  }
  @Post('drivers')
  createDriver(@CurrentUser() me: AuthUser, @Body() dto: CreateDriverDto) {
    return this.accounts.createDriver(me.id, dto);
  }
  @Get('drivers/:id')
  driver(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.detail(id, 'DRIVER');
  }
  @Post('drivers/:id/withdraw')
  @HttpCode(200)
  withdraw(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoneyDto) {
    return this.wallet.withdraw(me.id, id, dto.amount, dto.note);
  }

  // ----- الشركات -----
  @Get('companies')
  companies(@Query('q') q?: string, @Query('status') status?: string) {
    return this.accounts.list('COMPANY', q, status);
  }
  @Post('companies')
  createCompany(@CurrentUser() me: AuthUser, @Body() dto: CreateCompanyDto) {
    return this.accounts.createCompany(me.id, dto);
  }
  @Get('companies/:id')
  company(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.detail(id, 'COMPANY');
  }
  @Post('companies/:id/topup')
  @HttpCode(200)
  topUp(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoneyDto) {
    return this.wallet.topUp(me.id, id, dto.amount, dto.note);
  }

  // ----- مشترك بين الاثنين -----
  @Patch('users/:id')
  update(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.accounts.update(me.id, id, dto);
  }
  @Post('users/:id/status')
  @HttpCode(200)
  status(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetStatusDto) {
    return this.accounts.setStatus(me.id, id, dto.status);
  }
  @Post('users/:id/reset-code')
  @HttpCode(200)
  resetCode(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.resetCode(me.id, id);
  }
  @Get('users/:id/statement')
  statement(@Param('id', ParseUUIDPipe) id: string, @Query('cursor') cursor?: string) {
    return this.wallet.statement(id, 50, cursor);
  }

  // ----- الإعدادات -----
  @Get('settings')
  getSettings() {
    return this.settings.getAll();
  }
  @Put('settings/:key')
  async setSetting(@CurrentUser() me: AuthUser, @Param('key') key: string, @Body() dto: SettingDto) {
    await this.settings.set(key, dto.value);
    await this.prisma.auditLog.create({ data: { actorId: me.id, action: 'SETTING_CHANGED', targetType: 'Setting', targetId: key, meta: dto.value as any } });
    return this.settings.getAll();
  }

  // ----- الأماكن المعروفة (تظهر في بحث كل الشركات) -----
  private async readKnown(): Promise<KnownPlace[]> {
    const row = await this.prisma.setting.findUnique({ where: { key: 'KNOWN_PLACES' } });
    return Array.isArray(row?.value) ? (row!.value as unknown as KnownPlace[]) : [];
  }
  private async writeKnown(list: KnownPlace[]) {
    await this.prisma.setting.upsert({
      where: { key: 'KNOWN_PLACES' },
      create: { key: 'KNOWN_PLACES', value: list as any },
      update: { value: list as any },
    });
  }
  @Get('places')
  places() {
    return this.readKnown();
  }
  @Post('places')
  async addPlace(@Body() dto: KnownPlaceDto) {
    const list = await this.readKnown();
    if (list.length >= 500) throw new BadRequestException('وصلت للحد الأقصى من الأماكن (500)');
    const p = { id: randomUUID(), name: dto.name.trim(), lat: dto.lat, lng: dto.lng };
    await this.writeKnown([p, ...list]);
    return p;
  }
  @Delete('places/:id')
  async delPlace(@Param('id') id: string) {
    await this.writeKnown((await this.readKnown()).filter((x) => x.id !== id));
    return { ok: true };
  }

  // ----- الرسائل -----
  @Post('messages')
  sendMessage(@CurrentUser() me: AuthUser, @Body() dto: SendMessageDto) {
    return this.messages.send(me.id, dto);
  }
  @Get('messages')
  sentMessages() {
    return this.messages.sent();
  }

  // ----- صندوق البلاغات ورسائل الدعم -----
  @Get('inbox')
  inboxList(@Query('status') status?: string) {
    return this.inbox.list(status === 'done' ? 'done' : 'open');
  }
  @Get('inbox/count')
  async inboxCount() {
    return { count: await this.inbox.count() };
  }
  @Post('inbox/:id/done')
  inboxDone(@Param('id', ParseUUIDPipe) id: string) {
    return this.inbox.setDone(id, true);
  }
  @Post('inbox/:id/reopen')
  inboxReopen(@Param('id', ParseUUIDPipe) id: string) {
    return this.inbox.setDone(id, false);
  }

  // ----- سجل العمليات -----
  @Get('audit')
  audit(@Query('take') take?: string) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' }, take: Math.min(Number(take) || 100, 300),
      include: { actor: { select: { name: true } } },
    });
  }
}
