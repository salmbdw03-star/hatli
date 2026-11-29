/**
 * اختبارات آلية لحركة الفلوس: الشحن، الحجز، الإلغاء، التسليم، العمولة، السحب، الاشتراك الشهري.
 * تعمل على قاعدة بيانات اختبار منفصلة اسمها ينتهي بـ _test، ولا تلمس قاعدتك الحقيقية أبداً.
 * التشغيل: انظر test/README.txt
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { after, before, beforeEach, describe, test } from 'node:test';
import { AuditService } from '../src/common/audit.service';
import { MonthlyFeeService } from '../src/billing/monthly-fee.service';
import { OrdersService } from '../src/orders/orders.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { PushService } from '../src/push/push.service';
import { SettingsService } from '../src/settings/settings.service';
import { WalletService } from '../src/wallet/wallet.service';

// ---------- حماية: لا نشتغل إلا على قاعدة اسمها ينتهي بـ _test ----------
const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error('ضع رابط قاعدة الاختبار في المتغير TEST_DATABASE_URL (انظر test/README.txt)');
  process.exit(1);
}
const dbName = new URL(url).pathname.replace(/^\//, '');
if (!dbName.endsWith('_test')) {
  console.error(`رفضت التشغيل: اسم القاعدة "${dbName}" لا ينتهي بـ _test. هذا لحمايتك من مسح قاعدتك الحقيقية.`);
  process.exit(1);
}

const prisma = new PrismaService({ datasourceUrl: url });
const audit = new AuditService(prisma);
const settings = new SettingsService(prisma);
const wallet = new WalletService(prisma, settings, audit);
const push = new PushService(prisma);
const orders = new OrdersService(prisma, settings, wallet, audit, push);
const fees = new MonthlyFeeService(prisma, settings, wallet, push);

// ---------- نقاط ثابتة: 1 درجة عرض = 111195 متراً تقريباً ----------
const A = { lat: 32.1, lng: 20.0 };
const at = (deg: number) => ({ lat: A.lat + deg, lng: A.lng });
const SHORT = at(0.009); // حوالي 1.3 كم بالطريق، السعر 12
const MID = at(0.045);   // حوالي 6.5 كم، السعر 20
const FAR = at(0.17);    // حوالي 24.6 كم، السعر 45 (35 + 5 كم × 2)
const FAR_AWAY = at(0.02); // بعيد عن الاستلام والتسليم (أكثر من 100 متر)

let phoneSeq = 0;
async function mkUser(role: 'ADMIN' | 'COMPANY' | 'DRIVER', name: string, createdAt?: Date) {
  const u = await prisma.user.create({
    data: { role, name, phone: `2189${String(Date.now()).slice(-5)}${String(++phoneSeq).padStart(3, '0')}`, secretHash: 'x', ...(createdAt ? { createdAt } : {}) },
  });
  await prisma.wallet.create({ data: { userId: u.id } });
  if (role === 'DRIVER') await prisma.driverProfile.create({ data: { userId: u.id, vehicleType: 'سيارة', plateNumber: '1' } });
  if (role === 'COMPANY') await prisma.companyProfile.create({ data: { userId: u.id, locationText: 'بنغازي' } });
  return u;
}

async function w(userId: string) {
  const x = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
  return { balance: Number(x.balance), reserved: Number(x.reserved), debt: Number(x.debt) };
}

/** مجموع كل الفلوس في النظام (الرصيد + المحجوز). يجب أن يساوي دائماً ما أُدخل بالشحن */
async function totalMoney() {
  const all = await prisma.wallet.findMany();
  return all.reduce((s, x) => s + Number(x.balance) + Number(x.reserved), 0);
}

const offer = (tripId: string, driverId: string, ms = 60_000) =>
  prisma.trip.update({ where: { id: tripId }, data: { offeredToId: driverId, offerExpiresAt: new Date(Date.now() + ms) } });

async function tripsOf(orderId: string) {
  return prisma.trip.findMany({ where: { orderId }, orderBy: { sequence: 'asc' } });
}

let admin: Awaited<ReturnType<typeof mkUser>>;
let company: Awaited<ReturnType<typeof mkUser>>;
let driver: Awaited<ReturnType<typeof mkUser>>;
let driver2: Awaited<ReturnType<typeof mkUser>>;

before(async () => {
  console.log(`قاعدة الاختبار: ${dbName}`);
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
  await prisma.$connect();
  const [{ current_database }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  assert.ok(current_database.endsWith('_test'), 'القاعدة المتصلة ليست قاعدة اختبار');
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "User", "Setting" CASCADE');
  admin = await mkUser('ADMIN', 'الأدمن');
  company = await mkUser('COMPANY', 'مطبعة', new Date());
  driver = await mkUser('DRIVER', 'مندوب 1');
  driver2 = await mkUser('DRIVER', 'مندوب 2');
});

after(async () => { await prisma.$disconnect(); });

const topUp = (amount: string, who = company) => wallet.topUp(admin.id, who.id, amount);
const place = (...drops: { lat: number; lng: number }[]) =>
  orders.create(company.id, drops.map((d) => ({ pickup: A, drop: d })));

describe('الشحن', () => {
  test('يرفض أقل من الحد الأدنى (150)', async () => {
    await assert.rejects(topUp('149'));
    assert.equal((await w(company.id)).balance, 0);
  });

  test('يقبل الحد الأدنى ويسجل سطراً في الكشف', async () => {
    await topUp('150');
    assert.equal((await w(company.id)).balance, 150);
    const rows = await prisma.ledgerEntry.findMany({ where: { wallet: { userId: company.id } } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].type, 'TOPUP');
    assert.equal(Number(rows[0].balanceAfter), 150);
  });

  test('يرفض المبالغ غير الصالحة', async () => {
    for (const bad of ['0', '-5', 'abc', '']) await assert.rejects(topUp(bad), `يجب رفض "${bad}"`);
    assert.equal((await w(company.id)).balance, 0);
  });

  test('الحد الأدنى يتبع الإعدادات', async () => {
    await settings.set('MIN_TOPUP', 100);
    await topUp('100');
    assert.equal((await w(company.id)).balance, 100);
    await settings.set('MIN_TOPUP', 300);
    await assert.rejects(topUp('250'));
  });
});

describe('التسعير', () => {
  test('الشرائح المعتمدة', async () => {
    assert.equal(Number((await orders.price(A, SHORT)).price), 12);
    assert.equal(Number((await orders.price(A, MID)).price), 20);
    assert.equal(Number((await orders.price(A, FAR)).price), 45);
  });
});

describe('حجز الأجرة', () => {
  test('الطلب يحجز المبلغ من الرصيد ويسجل سطر RESERVE', async () => {
    await topUp('150');
    const o = await place(SHORT);
    assert.equal(o.total, '12');
    assert.deepEqual(await w(company.id), { balance: 138, reserved: 12, debt: 0 });
    const r = await prisma.ledgerEntry.findFirst({ where: { type: 'RESERVE', orderId: o.id } });
    assert.equal(Number(r?.amount), -12);
    assert.equal(await totalMoney(), 150);
  });

  test('الرصيد لا يكفي: يُرفض الطلب كاملاً بدون أي أثر', async () => {
    await topUp('150');
    await assert.rejects(place(FAR, FAR, FAR, FAR)); // 180 > 150
    assert.deepEqual(await w(company.id), { balance: 150, reserved: 0, debt: 0 });
    assert.equal(await prisma.order.count(), 0);
    assert.equal(await prisma.trip.count(), 0);
  });

  test('طلبات متزامنة لا تتجاوز الرصيد أبداً', async () => {
    await topUp('150');
    const res = await Promise.allSettled([place(FAR), place(FAR), place(FAR), place(FAR)]); // كل واحد 45
    assert.equal(res.filter((r) => r.status === 'fulfilled').length, 3);
    assert.deepEqual(await w(company.id), { balance: 15, reserved: 135, debt: 0 });
    assert.equal(await totalMoney(), 150);
  });
});

describe('الإلغاء', () => {
  test('الإلغاء قبل القبول يرجع المبلغ كاملاً، ولا يتكرر', async () => {
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await orders.cancelTrip(t.id, 'ألغته الشركة', (x) => x.status === 'PENDING');
    assert.deepEqual(await w(company.id), { balance: 150, reserved: 0, debt: 0 });
    await assert.rejects(orders.cancelTrip(t.id, 'ألغته الشركة', (x) => x.status === 'PENDING'));
    assert.deepEqual(await w(company.id), { balance: 150, reserved: 0, debt: 0 });
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status, 'CANCELLED');
  });

  test('الشركة لا تلغي بعد قبول المندوب، والفلوس تبقى محجوزة', async () => {
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    await orders.accept(driver.id, t.id);
    await assert.rejects(orders.cancelTrip(t.id, 'ألغته الشركة', (x) => x.status === 'PENDING'));
    assert.deepEqual(await w(company.id), { balance: 130, reserved: 20, debt: 0 });
  });

  test('الأدمن يلغي بعد القبول ويرجع المبلغ للشركة', async () => {
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    await orders.accept(driver.id, t.id);
    await orders.cancelTrip(t.id, 'ألغاه الأدمن', () => true, admin.id);
    assert.deepEqual(await w(company.id), { balance: 150, reserved: 0, debt: 0 });
    assert.equal(await totalMoney(), 150);
  });
});

describe('التوصيل والعمولة', () => {
  test('مشوار كامل: أرباح المندوب = السعر − العمولة، والعمولة للأدمن', async () => {
    await topUp('150');
    const o = await place(MID); // 20
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    await orders.accept(driver.id, t.id);
    await orders.pickup(driver.id, t.id, A.lat, A.lng);
    const res = await orders.deliver(driver.id, t.id, MID.lat, MID.lng);
    assert.equal(res.earned, '18');
    assert.deepEqual(await w(company.id), { balance: 130, reserved: 0, debt: 0 });
    assert.equal((await w(driver.id)).balance, 18);
    assert.equal((await w(admin.id)).balance, 2);
    assert.equal(await totalMoney(), 150); // لا فلوس ضاعت ولا اتولدت
    assert.equal((await prisma.trip.findUniqueOrThrow({ where: { id: t.id } })).status, 'DELIVERED');
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status, 'COMPLETED');
  });

  test('العمولة تتبع الإعدادات', async () => {
    await settings.set('COMMISSION', 3);
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    await orders.accept(driver.id, t.id);
    await orders.pickup(driver.id, t.id, A.lat, A.lng);
    await orders.deliver(driver.id, t.id, MID.lat, MID.lng);
    assert.equal((await w(driver.id)).balance, 17);
    assert.equal((await w(admin.id)).balance, 3);
  });

  test('يرفض الاستلام والتسليم من مكان بعيد', async () => {
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    await orders.accept(driver.id, t.id);
    await assert.rejects(orders.pickup(driver.id, t.id, FAR_AWAY.lat, FAR_AWAY.lng));
    await orders.pickup(driver.id, t.id, A.lat, A.lng);
    await assert.rejects(orders.deliver(driver.id, t.id, FAR_AWAY.lat, FAR_AWAY.lng));
    assert.equal((await w(driver.id)).balance, 0);
    assert.equal((await w(company.id)).reserved, 20);
  });

  test('التسليم لا يتكرر ولا يدفع مرتين', async () => {
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    await orders.accept(driver.id, t.id);
    await orders.pickup(driver.id, t.id, A.lat, A.lng);
    const res = await Promise.allSettled([
      orders.deliver(driver.id, t.id, MID.lat, MID.lng),
      orders.deliver(driver.id, t.id, MID.lat, MID.lng),
    ]);
    assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal((await w(driver.id)).balance, 18);
    assert.equal((await w(admin.id)).balance, 2);
    assert.equal(await totalMoney(), 150);
  });

  test('طلب بمشوارين: إلغاء الأول يرجع أجرته فقط، وتسليم الثاني يكمل الطلب', async () => {
    await topUp('150');
    const o = await place(SHORT, MID); // 12 + 20
    const [t1, t2] = await tripsOf(o.id);
    assert.deepEqual(await w(company.id), { balance: 118, reserved: 32, debt: 0 });
    await orders.cancelTrip(t1.id, 'ألغته الشركة', (x) => x.status === 'PENDING');
    assert.deepEqual(await w(company.id), { balance: 130, reserved: 20, debt: 0 });
    await offer(t2.id, driver.id);
    await orders.accept(driver.id, t2.id);
    await orders.pickup(driver.id, t2.id, A.lat, A.lng);
    await orders.deliver(driver.id, t2.id, MID.lat, MID.lng);
    assert.deepEqual(await w(company.id), { balance: 130, reserved: 0, debt: 0 });
    assert.equal((await w(driver.id)).balance, 18);
    assert.equal((await w(admin.id)).balance, 2);
    assert.equal(await totalMoney(), 150);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status, 'COMPLETED');
  });
});

describe('قبول المشاوير', () => {
  test('العرض لمندوب آخر أو المنتهي لا يُقبل', async () => {
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    await assert.rejects(orders.accept(driver2.id, t.id));
    await offer(t.id, driver.id, -1000); // انتهت مهلته
    await assert.rejects(orders.accept(driver.id, t.id));
    assert.equal((await prisma.trip.findUniqueOrThrow({ where: { id: t.id } })).status, 'PENDING');
  });

  test('المندوب لا يقبل مشواراً ثانياً وعنده مشوار جارٍ', async () => {
    await topUp('150');
    const o1 = await place(SHORT);
    const o2 = await place(MID);
    const [t1] = await tripsOf(o1.id);
    const [t2] = await tripsOf(o2.id);
    await offer(t1.id, driver.id);
    await offer(t2.id, driver.id);
    await orders.accept(driver.id, t1.id);
    await assert.rejects(orders.accept(driver.id, t2.id));
  });

  test('قبول متزامن لنفس المشوار: ينجح مرة واحدة فقط', async () => {
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    const res = await Promise.allSettled([orders.accept(driver.id, t.id), orders.accept(driver.id, t.id)]);
    assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1);
  });
});

describe('سحب المندوب', () => {
  test('لا يسحب أكثر من رصيده، ويسحب رصيده كاملاً', async () => {
    await topUp('150');
    const o = await place(MID);
    const [t] = await tripsOf(o.id);
    await offer(t.id, driver.id);
    await orders.accept(driver.id, t.id);
    await orders.pickup(driver.id, t.id, A.lat, A.lng);
    await orders.deliver(driver.id, t.id, MID.lat, MID.lng); // رصيده 18
    await assert.rejects(wallet.withdraw(admin.id, driver.id, '100'));
    assert.equal((await w(driver.id)).balance, 18);
    await wallet.withdraw(admin.id, driver.id, '18');
    assert.equal((await w(driver.id)).balance, 0);
  });
});

describe('الاشتراك الشهري', () => {
  const old = () => new Date(Date.now() - 90 * 24 * 3600 * 1000);

  test('مطفأ افتراضياً: لا يخصم شيئاً', async () => {
    const c = await mkUser('COMPANY', 'قديمة', old());
    await topUp('150', c);
    await fees.run();
    assert.equal((await w(c.id)).balance, 150);
  });

  test('يخصم مرة واحدة فقط في الدورة الواحدة', async () => {
    const c = await mkUser('COMPANY', 'قديمة', old());
    await topUp('150', c);
    await settings.set('MONTHLY_FEE', { enabled: true, amount: 50, day: 1 });
    await fees.run();
    await fees.run();
    assert.equal((await w(c.id)).balance, 100);
    assert.equal((await w(admin.id)).balance, 50);
  });

  test('الشركة الجديدة (أنشئت بعد بداية الدورة) لا تُحاسَب', async () => {
    await topUp('150');
    await settings.set('MONTHLY_FEE', { enabled: true, amount: 50, day: 1 });
    await fees.run();
    assert.equal((await w(company.id)).balance, 150);
  });

  test('رصيد لا يكفي: يُسجَّل دَيناً ويُسدَّد من أول شحن', async () => {
    const c = await mkUser('COMPANY', 'قديمة', old());
    await settings.set('MONTHLY_FEE', { enabled: true, amount: 50, day: 1 });
    await fees.run();
    await fees.run();
    assert.deepEqual(await w(c.id), { balance: 0, reserved: 0, debt: 50 }); // لم يتكرر الدين
    await topUp('150', c);
    assert.deepEqual(await w(c.id), { balance: 100, reserved: 0, debt: 0 });
    assert.equal((await w(admin.id)).balance, 50);
    assert.equal(await totalMoney(), 150);
  });
});
