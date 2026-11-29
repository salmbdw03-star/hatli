# هاتلي — الخادم (Backend)

## التشغيل لأول مرة
1. انسخ `.env.example` إلى `.env` وعدّل القيم (قاعدة البيانات، JWT_SECRET، رقم وكلمة سر الأدمن).
2. `npm install`
3. `npx prisma migrate dev --name init`  (ينشئ الجداول)
4. `npm run seed`  (ينشئ حساب الأدمن والإعدادات الافتراضية)
5. `npm run start:dev`  (الخادم على http://localhost:4000/api)

## نقاط الدخول الحالية
- `POST /api/auth/login` ، `GET /api/auth/me` ، `POST /api/auth/change-secret`
- `GET /api/admin/overview` ، المندوبون والشركات (`/api/admin/drivers`, `/api/admin/companies`) ، الشحن والسحب ، الإعدادات ، الرسائل ، سجل العمليات
- `GET /api/me/wallet` ، `GET /api/me/messages`
