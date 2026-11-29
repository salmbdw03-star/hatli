import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SETTING_DEFAULTS, SETTING_KEYS, SettingKey } from './settings.defaults';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getAll(): Promise<Record<SettingKey, any>> {
    const rows = await this.prisma.setting.findMany();
    const out: Record<string, any> = {};
    for (const key of SETTING_KEYS) {
      const row = rows.find((r) => r.key === key);
      const def: any = SETTING_DEFAULTS[key];
      out[key] = row
        ? (typeof def === 'object' && !Array.isArray(def) ? { ...def, ...(row.value as object) } : row.value)
        : def;
      // أسعار محفوظة فارغة (لم تُضبط فعلياً) تُعامل كأنها غير محفوظة فتظهر الأسعار الافتراضية
      if (key === 'PRICING' && row && !((row.value as any)?.tiers?.length)) out[key] = def;
    }
    return out as Record<SettingKey, any>;
  }

  async get<K extends SettingKey>(key: K): Promise<any> {
    return (await this.getAll())[key];
  }

  async set(key: string, value: unknown) {
    if (!SETTING_KEYS.includes(key as SettingKey)) throw new BadRequestException('إعداد غير معروف: ' + key);
    this.validate(SETTING_DEFAULTS[key as SettingKey], value, key);
    return this.prisma.setting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue },
      update: { value: value as Prisma.InputJsonValue },
    });
  }

  /** يتأكد أن شكل القيمة ونوعها مطابق للافتراضي، والأرقام غير سالبة */
  private validate(def: unknown, value: unknown, path: string): void {
    if (Array.isArray(def)) {
      if (!Array.isArray(value)) throw new BadRequestException(`القيمة غير صالحة: ${path}`);
      return;
    }
    if (def !== null && typeof def === 'object') {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new BadRequestException(`القيمة غير صالحة: ${path}`);
      }
      for (const [k, v] of Object.entries(value as object)) {
        if (!(k in (def as object))) throw new BadRequestException(`حقل غير معروف: ${path}.${k}`);
        this.validate((def as any)[k], v, `${path}.${k}`);
      }
      return;
    }
    if (typeof value !== typeof def) throw new BadRequestException(`نوع القيمة غير صالح: ${path}`);
    if (typeof value === 'number' && (!Number.isFinite(value) || value < 0)) {
      throw new BadRequestException(`القيمة يجب أن تكون رقماً غير سالب: ${path}`);
    }
  }
}
