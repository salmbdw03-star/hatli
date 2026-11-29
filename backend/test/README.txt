اختبارات حركة الفلوس
====================
تعمل على قاعدة بيانات منفصلة اسمها delivery_test، ولا تلمس قاعدتك الحقيقية (delivery).
والبرنامج يرفض التشغيل إن لم ينتهِ اسم القاعدة بـ _test.

مرة واحدة فقط: أنشئ قاعدة الاختبار (PowerShell من مجلد backend):
    createdb -U postgres delivery_test

كل مرة تريد فيها الاختبار (بدّل كلمة_السر بكلمة سر postgres عندك):
    $env:TEST_DATABASE_URL="postgresql://postgres:كلمة_السر@localhost:5432/delivery_test"
    npm run test:money

النتيجة: سطر ✔ لكل اختبار ناجح، و ✖ مع شرح الخطأ لكل فاشل.
