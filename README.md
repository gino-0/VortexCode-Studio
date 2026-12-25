# CodeForge Connected

بيشتغل في المتصفح من غير سيرفر: JavaScript وPython وSQL (SQLite) وHTML وCSS، وXML (فحص صلاحية). باقي اللغات (C++ وJava وRust وGo وC# وPHP وRuby وغيرها) بتشتغل عبر محرك خارجي.

## النشر على Cloudflare Pages (مجاني)
1. ارفع الملفات على GitHub (index.html و functions/ في الجذر).
2. Cloudflare ← Workers & Pages ← Create ← Pages ← Connect to Git. Framework: None، Build command فاضي، Output directory: `.`
3. اختياريًا: في Settings ← Variables and Secrets، أضف `ACCESS_KEY` (Secret) = كلمة سر طويلة لحماية الـAPI.
4. Redeploy، وبعدها اضغط «تحديث اللغات المتاحة على السيرفر» (الموقع هيطلب كلمة السر).

بديل: `npm i` ثم `npx wrangler login` ثم `npm run deploy`. محليًا: انسخ `.dev.vars.example` إلى `.dev.vars` ثم `npm run dev`. رفع index.html أو ZIP كملفات ثابتة مش كفاية.

## المحرك الخارجي
- **من غير `PISTON_BASE_URL`**: Rust يشتغل مباشرة عبر Rust Playground. لتشغيل اللغات البعيدة الأخرى بإعداد موثوق، أضف `ONECOMPILER_TOKEN` (Secret) في Cloudflare Pages؛ سيستخدم OneCompiler تلقائيًا للغات المدعومة. من دونه يجرب الموقع Wandbox ثم Judge0 العام، وقد يتوقفان أو يحدّا الطلبات. بديلًا استخدم Judge0 خاصًا عبر `JUDGE0_BASE_URL` و`JUDGE0_TOKEN` أو Piston خاصًا عبر `PISTON_BASE_URL` و`PISTON_TOKEN`. أضف `ACCESS_KEY` لحماية API، ولا تكتب أسرارًا في الكود الذي تشغّله.
- **مع `PISTON_BASE_URL`**: بتستخدم Piston بتاعك، مثل `https://engine.example.com/api/v2` (محتاج VPS فيه Docker). Piston العام على emkc.org محتاج تصريح من 15 فبراير 2026.

لإعداد OneCompiler: احصل على API token من حساب/خدمة OneCompiler، ثم أضفه في Cloudflare Pages ← Settings ← Variables and Secrets باسم `ONECOMPILER_TOKEN` واجعله Secret، وبعدها أعد النشر. لا تضع المفتاح داخل `index.html` أو في GitHub.

## أمان
- يُفضّل إضافة `ACCESS_KEY` قبل مشاركة الرابط. أضف Rate Limiting من Cloudflare على `/api/execute`.
- حدود الكود: 60 ألف حرف، والمدخلات 10 آلاف.

## التحقق
شغّل `npm test` لاختبار بدائل المحركات، والتحقق من خرائط اللغات المتاحة في Judge0، ومتابعة نتائج التشغيل غير المتزامن. تم فحص صياغة JavaScript للواجهة والـFunction. لم يتم التحقق من المحركات العامة أو تحميل Pyodide وsql.js داخل متصفح فعلي، ولا من النشر على Cloudflare.
