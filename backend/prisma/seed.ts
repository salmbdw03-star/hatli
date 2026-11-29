import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { normalizePhone } from '../src/common/phone.util';
import { SETTING_DEFAULTS } from '../src/settings/settings.defaults';

const prisma = new PrismaClient();

async function main() {
  const phone = normalizePhone(process.env.ADMIN_PHONE ?? '');
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!phone) throw new Error('ADMIN_PHONE غير صحيح أو غير موجود في .env');
  if (password.length < 12 || password.startsWith('ChangeThis')) {
    throw new Error('ADMIN_PASSWORD ضعيفة. اختر كلمة سر قوية من 12 حرفاً فأكثر وضعها في .env');
  }

  const secretHash = await bcrypt.hash(password, 12);
  const admin = await prisma.user.upsert({
    where: { phone },
    create: {
      role: 'ADMIN', phone, name: 'المدير', secretHash, mustChangeSecret: false,
      wallet: { create: {} },
    },
    // لو الحساب موجود نحدّث كلمة السر فقط ونقفل الجلسات القديمة
    update: { secretHash, tokenVersion: { increment: 1 } },
  });
  const hasWallet = await prisma.wallet.findUnique({ where: { userId: admin.id } });
  if (!hasWallet) await prisma.wallet.create({ data: { userId: admin.id } });

  for (const [key, value] of Object.entries(SETTING_DEFAULTS)) {
    await prisma.setting.upsert({ where: { key }, create: { key, value: value as any }, update: {} });
  }
  console.log('تم: حساب الأدمن والإعدادات الافتراضية جاهزة.');
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); }).finally(() => prisma.$disconnect());
