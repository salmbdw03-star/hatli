# تشغيل هاتلي على جهازك (المرحلة 1)

## 0) المتطلبات
Node.js و PostgreSQL مثبتان، والمجلد خارج OneDrive (مثلاً C:\hatli).

## 1) قاعدة البيانات
افتح pgAdmin وأنشئ قاعدة بيانات اسمها `delivery`.

## 2) الخادم (backend)
افتح Terminal في VS Code داخل مجلد backend:
```
copy .env.example .env
```
عدّل `.env`:
- DATABASE_URL: ضع كلمة سر postgres مكان YOUR_PASSWORD
- JWT_SECRET: نص عشوائي طويل. لتوليده: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- ADMIN_PHONE و ADMIN_PASSWORD: رقمك وكلمة سر قوية (12 حرفاً فأكثر). لا ترسلهما لأحد.

ثم:
```
npm install
npx prisma migrate dev --name init
npm run seed
npm run start:dev
```
الخادم يعمل على http://localhost:4000/api

## 3) الواجهة (frontend)
Terminal ثانٍ داخل مجلد frontend:
```
copy .env.local.example .env.local
npm install
npm run dev
```
افتح http://localhost:3000

## 4) جرّب
- سجّل دخول بالأدمن (رقمك وكلمة السر من .env).
- أو اضغط "دخول كزائر" لتجربة الشاشات ببيانات وهمية.
