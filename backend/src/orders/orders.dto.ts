import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsLatitude, IsLongitude, IsOptional, IsString, IsUUID,
  Length, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class PointDto {
  @Type(() => Number) @IsLatitude() lat: number;
  @Type(() => Number) @IsLongitude() lng: number;
  @IsOptional() @IsString() @MaxLength(200) text?: string;
}

export class TripInputDto {
  @ValidateNested() @Type(() => PointDto) pickup: PointDto;
  @ValidateNested() @Type(() => PointDto) drop: PointDto;
  @IsOptional() @IsString() @MaxLength(300) notes?: string;
  @IsOptional() @IsString() @MaxLength(80) recipientName?: string;
  @IsOptional() @IsString() @MaxLength(30) recipientPhone?: string;
  @IsOptional() @IsString() @Matches(/^\d{1,7}(\.\d{1,3})?$/, { message: 'قيمة البضاعة غير صالحة' }) goodsValue?: string;
}

export class CreateOrderDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => TripInputDto)
  trips: TripInputDto[];
  @IsOptional() @IsIn(['SENDER', 'RECIPIENT']) payer?: 'SENDER' | 'RECIPIENT';
}

export class QuoteDto extends CreateOrderDto {}

export class LocationDto {
  @Type(() => Number) @IsLatitude() lat: number;
  @Type(() => Number) @IsLongitude() lng: number;
}

/** تأكيد الاستلام/التسليم: الموقع دائماً، والصورة (JPEG مصغّرة) مطلوبة فقط لو كان المندوب بعيداً عن النقطة */
export class ConfirmDto extends LocationDto {
  @IsOptional() @IsString() @MaxLength(290000) photo?: string;
}

export class AvailabilityDto {
  @IsBoolean() available: boolean;
}

export class RatingDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(5) stars: number;
  @IsOptional() @IsString() @MaxLength(300) comment?: string;
}

export class ProblemDto {
  @IsString() @IsIn(['NOT_RECEIVED', 'DAMAGED', 'LATE', 'DRIVER_BEHAVIOR', 'OTHER']) reason: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class PlaceDto {
  @IsString() @Length(1, 60) name: string;
  @Type(() => Number) @IsLatitude() lat: number;
  @Type(() => Number) @IsLongitude() lng: number;
  @IsOptional() @IsString() @MaxLength(200) text?: string;
}

export class AssignDto {
  @IsUUID() driverId: string;
}

export class CancelDto {
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}
