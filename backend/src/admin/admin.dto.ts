import { Type } from 'class-transformer';
import {
  IsDefined, IsEnum, IsIn, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf,
} from 'class-validator';
import { MessageAudience } from '@prisma/client';

const AMOUNT = /^\d{1,9}(\.\d{1,3})?$/;

export class CreateDriverDto {
  @IsString() @Length(2, 80) name: string;
  @IsString() @MaxLength(32) phone: string;
  @IsString() @Length(2, 40) vehicleType: string;
  @IsString() @Length(1, 20) plateNumber: string;
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string;
}

export class CreateCompanyDto {
  @IsString() @Length(2, 80) name: string;
  @IsString() @MaxLength(32) phone: string;
  @IsString() @Length(2, 200) locationText: string;
  @IsOptional() @Type(() => Number) @IsNumber() lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() lng?: number;
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string;
}

export class UpdateUserDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string;
  // مندوب
  @IsOptional() @IsString() @Length(2, 40) vehicleType?: string;
  @IsOptional() @IsString() @Length(1, 20) plateNumber?: string;
  // شركة
  @IsOptional() @IsString() @Length(2, 200) locationText?: string;
  @IsOptional() @Type(() => Number) @IsNumber() lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() lng?: number;
}

export class SetStatusDto {
  @IsIn(['ACTIVE', 'SUSPENDED']) status: 'ACTIVE' | 'SUSPENDED';
}

export class MoneyDto {
  @IsString() @Matches(AMOUNT, { message: 'المبلغ غير صالح' }) amount: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class ProfitWithdrawDto {
  @IsIn(['IBRAHIM', 'SALEM']) partner: 'IBRAHIM' | 'SALEM';
  @IsString() @Matches(AMOUNT, { message: 'المبلغ غير صالح' }) amount: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class SettingDto {
  // القيمة تتحقق منها SettingsService حسب نوع الإعداد
  @IsDefined() value: unknown;
}

export class SendMessageDto {
  @IsEnum(MessageAudience) audience: MessageAudience;
  @ValidateIf((o) => o.audience === 'SINGLE') @IsUUID() userId?: string;
  @IsOptional() @IsString() @MaxLength(80) title?: string;
  @IsString() @Length(1, 1000) body: string;
}

export class KnownPlaceDto {
  @IsString() @Length(2, 80) name: string;
  @Type(() => Number) @IsLatitude() lat: number;
  @Type(() => Number) @IsLongitude() lng: number;
}
