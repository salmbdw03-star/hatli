import { IsString, Length, MaxLength } from 'class-validator';

export class LoginDto {
  @IsString() @MaxLength(32)
  phone: string;

  @IsString() @Length(1, 128)
  secret: string;
}

export class ChangeSecretDto {
  @IsString() @Length(1, 128)
  current: string;

  @IsString() @Length(8, 128)
  next: string;
}

export class ChangePhoneDto {
  @IsString() @Length(1, 128)
  current: string;

  @IsString() @MaxLength(32)
  phone: string;
}
