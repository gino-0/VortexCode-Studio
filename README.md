# CodeForge Connected

بيشتغل في المتصفح من غير سيرفر: JavaScript وPython وSQL (SQLite) وHTML وCSS، وXML (فحص صلاحية). باقي اللغات (C++ وJava وRust وGo وC# وPHP وRuby وغيرها) بتشتغل عبر محرك خارجي.

## النشر على Cloudflare Pages (مجاني)
1. ارفع الملفات على GitHub (index.html و functions/ في الجذر).
2. Cloudflare ← Workers & Pages ← Create ← Pages ← Connect to Git. Framework: None، Build command فاضي، Output directory: `.`
3. اختياريًا: في Settings ← Variables and Secrets، أضف `ACCESS_KEY` (Secret) = كلمة سر طويلة لحماية الـAPI.
4. Redeploy، وبعدها اضغط «تحديث اللغات المتاحة على السيرفر» (الموقع هيطلب كلمة السر).

بديل: `npm i` ثم `npx wrangler login` ثم `npm run deploy`. محليًا: انسخ `.dev.vars.example` إلى `.dev.vars` ثم `npm run dev`. رفع index.html أو ZIP كملفات ثابتة مش كفاية.

## المحرك الخارجي
- **من غير `PISTON_BASE_URL`**: Rust يشتغل مباشرة عبر Rust Playground، وباقي اللغات تجرب Wandbox ثم Judge0. Piston العام لا يُستخدم إلا إذا ضبطت `PISTON_TOKEN` لأنه قد يرفض الطلبات بدون اعتماد. Judge0 العام قد يكون محدودًا أو متوقفًا؛ للاعتمادية أضف `JUDGE0_BASE_URL` و`JUDGE0_TOKEN` من إعدادات Cloudflare Pages (الـToken Secret)، أو استخدم Piston خاصًا عبر `PISTON_BASE_URL` و`PISTON_TOKEN`. لغات Judge0 تُعرض فقط إذا أعلنها الخادم. أضف `ACCESS_KEY` اختياريًا لحماية موقعك، ولا تكتب أسرارًا في الكود الذي تشغّله.
- **مع `PISTON_BASE_URL`**: بتستخدم Piston بتاعك، مثل `https://engine.example.com/api/v2` (محتاج VPS فيه Docker). Piston العام على emkc.org محتاج تصريح من 15 فبراير 2026.

## أمان
- يُفضّل إضافة `ACCESS_KEY` قبل مشاركة الرابط. أضف Rate Limiting من Cloudflare على `/api/execute`.
- حدود الكود: 60 ألف حرف، والمدخلات 10 آلاف.

## التحقق
شغّل `npm test` لاختبار بدائل المحركات، والتحقق من خرائط اللغات المتاحة في Judge0، ومتابعة نتائج التشغيل غير المتزامن. تم فحص صياغة JavaScript للواجهة والـFunction. لم يتم التحقق من المحركات العامة أو تحميل Pyodide وsql.js داخل متصفح فعلي، ولا من النشر على Cloudflare.
