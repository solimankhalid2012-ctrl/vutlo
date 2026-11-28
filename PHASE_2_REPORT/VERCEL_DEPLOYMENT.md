# VERCEL_DEPLOYMENT — نشر Vutlo (2026-11-28)

## الواجهة على Vercel

- **المشروع:** `solimankhalid2012-ctrls-projects/vutlo`
- **النطاق الإنتاجي:** `https://vutlo.vercel.app`
- **أحدث نشر:** `dpl_CMcjrRTyKPh8fF4yJ1MEWjGeqP4m`
  `https://vutlo-2l3z01b8j-solimankhalid2012-ctrls-projects.vercel.app`
  (مُعيَّن كـProduction ويخدم `https://vutlo.vercel.app`).
- **الإعداد:** Vite (`npm run build` → `dist`)، rewrites إلى الخلفية الجديدة على Render.
- **ملاحظة CLI:** `--prod --yes` يعيّن النشر إلى Production فعلاً؛ اختلاف تجزئة ملفات `dist/` محلياً عن تجزئة Vercel راجع لبيئة البناء، وليس لقدم الكود. تحقّقنا أن الحزمة المخدومة تحمل تعديلات 404 ولوحة المفاتيح ورسائل الجدولة.
- `vercel.json` يُعيد توجيه `/api/:path*` و`/u/:path*` و`/files/:path*` إلى `https://vutlo-api.onrender.com`، ثم SPA fallback إلى `/index.html`.
- `.vercelignore` يمنع رفع `.env*` و`.vercel` و`node_modules` و`dist` و`downloads` و`prisma/*.db` وreports/tests.
- ربط GitHub بـVercel ما زال غير مفعّل؛ النشر يتم من working copy عبر CLI.

## الخلفية الجديدة على Render

الخدمة القديمة `vutlo.onrender.com` تعمل بحساب آخر غير ظاهر في مساحة Render المتاحة، لذلك تعذّر ضبط أسرارها. بقرار من المشغّل أُنشئت خدمة جديدة:

- **Web Service:** `vutlo-api` — `srv-dc51dqk9v7es738q28eg`
  `https://vutlo-api.onrender.com` (Free، Virginia، Docker، `main`، health check `/api/health`، autoDeploy).
- **Postgres:** `vutlo-db` — `dpg-dc5189mi0phs73c0g80g-a` (Virtual instance، Virginia).
  **تنتهي في 2026-12-28** ما لم تُرقَّى إلى خطة مدفوعة؛ لا بطاقة دفع في الحساب حالياً.
- المتغيرات ضُبطت عبر استيراد ملف `.env` خارج المستودع (المفاتيح فقط، بلا قيم في السجلات):
  `NODE_ENV`, `HOST`, `TRUST_PROXY`, `JWT_SECRET`, `ADMIN_JWT_SECRET`, `ADMIN_PASS_HASH`, `DATABASE_URL`, `CLIENT_URL`, `VITE_SITE_URL`, `VUTLO_ALLOW_PRIVATE_URLS`.
- تم التحقق من تطابق `DATABASE_URL` المخزَّن مع القيمة المحلية عبر مقارنة تجزيء SHA-256 داخل المتصفح، دون طباعة القيمة.
- سرّا JWT وُليّدا مجدداً بعد ظهور جزء منهما مصادفةً في إخراج أداة أثناء استيراد `.env`؛ القيم القديمة لم تعد مستخدمة.
- `render.yaml`: `CLIENT_URL` = `https://vutlo.vercel.app,https://vutlo-api.onrender.com`، و`VITE_SITE_URL` = `https://vutlo.vercel.app`.
- ملفات الأسرار كلها خارج المستودع: `C:\Users\PC\AppData\Local\Temp\opencode\`.

## إصلاح Prisma المطلوب للإنتاج

الصورة كانت تبني `@prisma/client` بمخطط SQLite بينما `DATABASE_URL` على Render PostgreSQL، فسقط الاتصال إلى الذاكرة (`@prisma/client did not initialize yet`). أُصلح ذلك بـ:

- `prisma/schema.postgres.prisma`: نسخة من المخطط بمزوّد `postgresql` و`binaryTargets = ["native","debian-openssl-3.0.x"]` (مخطط التطوير SQLite لم يتغيّر).
- `Dockerfile`: توليد عميل Prisma بمخطط PostgreSQL في مرحلة البناء، نسخ العميل وCLI إلى صورة التشغيل، وتطبيق `prisma db push --skip-generate` عند الإقلاع قبل تشغيل السيرفر.
- `.dockerignore` يمنع دخول `.env*` و`.git` و`node_modules` و`dist` و`downloads` وreports/tests إلى سياق البناء.
- أُضيف تسجيل مُطهَّر لخطأ اتصال Prisma (بلا رابط ولا رموز) بعد تعذّر تشخيص أول نشر؛ كشف السجل أن المحرك وُلّد لـ`debian-openssl-1.1.x` بينما يحتاج التشغيل `debian-openssl-3.0.x`، فأُضيف الهدف الصريح.

## التحقق

- محلياً بعد التغييرات: `npm run lint` نظيف، `npm test -- --run` = 482/482 في 38 ملفاً.
- `GET /` و`/download` = 200 HTML، `/favicon.svg` = 200، `/u/does-not-exist` = 404 من الخلفية.
- سلسلة الدفعات: `343c157` (Phase 2) ← `4915a9d` (الخدمة الجديدة وrewrites) ← `05009fc` (تشخيص Prisma المُطهَّر) ← `b12aeed` (تصحيح محرك OpenSSL) ← `806f66c` (توثيق الحالة) ← `523040f` (النطاق المعياري وبصمة CSP) ← `54a9271` (توثيق النشر) ← `fc604b2` (404/وصولية/حالات الجدولة/CI) ← `5c65aad` (تحديد عُمل Vitest في CI) ← الدفعة الختامية لتوحيد الاسم التجاري.
- **الحالة النهائية:** آخر نشر إنتاجي `vutlo-hcjl2tyh9-solimankhalid2012-ctrls-projects.vercel.app` مع توجيه Production إلى `https://vutlo.vercel.app` (من الدفعة `a3d69b0`)؛ CI المقابل `46171891737` أخضر بكل الوظائف. `/api/health` على كلٍّ من Vercel و`https://vutlo-api.onrender.com` يعيد `db:"postgres"` مع yt-dlp `2026.11.23` وبلا حقل `bin`؛ لا وضع ذاكرة في الإنتاج.
- تحقّق نهائي على `https://vutlo.vercel.app`: canonical واحد، CSP بطبعة `N2BWjZid`، لا أثر لـ`VideoVault`/`videovault.pro`، لا رابط manifest، sitemap فيه 18 رابطاً معيارياً وصفر روابط قديمة، robots محدّث، وصفحة 404 تُعرض من DOM عبر المسار wildcard (الـHTML الأولي هو SPA shell).
- الجداول أُنشئت تلقائياً عبر `prisma db push` عند إقلاع الحاوية.
- بقرار المشغّل، canonical وJSON-LD في `index.html` و`Sitemap` في `robots.txt` وكل `<loc>` في `sitemap.xml` تشير الآن إلى `https://vutlo.vercel.app`؛ كذلك روابط ملحق Chrome الافتراضية و`.github/workflows/keepalive.yml` (بات يوقظ `vutlo-api`). ضُبط `VITE_SITE_URL=https://vutlo.vercel.app` في بيئة Production على Vercel.
- تغيير JSON-LD غيّر بصمته، فحدَّثنا `SCRIPT_DIGESTS.jsonld` في `server/config/csp.js`؛ تحقّقنا أن ترويسة CSP الصادرة من Render تحمل البصمة الجديدة، و476/476 اختبار ما زالت ناجحة.
- أُضيف `.github/workflows/ci.yml` مع `npm ci` و`npm audit --audit-level=high` وlint وtests وbuild، و`.github/dependabot.yml` لتحديثات npm وActions أسبوعياً. الاختبارات تعمل في 4 وظائف، كل ملف في عملية vitest منفصلة، مع Node 24 (توافق top-level await في `ytdlpService`) ومنع تشغيل عملية yt-dlp حقيقية في الوحدة. التشغيل النهائي الناجح: `46171457045` (جميع الوظائف الخمس ✅).
- `vercel.json` يطبّق الآن CSP نفسه الذي يطبّقه الخادم على الواجهة الثابتة (بما فيه بصمتا السكربتين)، مع حارس اختبار يمنع انحراف البصمات. ترويسة CSP ظاهرة فعلياً على `https://vutlo.vercel.app`.
- توحيد الاسم التجاري إلى `Vutlo` في الترويسة والفوتر ولوحة الأدمن وملحق Chrome، مع اختبار يمنع رجوع `VideoVault`.
- تصلب إضافي: كلمة سر الفيديو في الذاكرة فقط، موافقة صريحة قبل إرسال رابط الفيديو لخدمة QR خارجية، منع تحويل ملف ضيف آخر، ترويسات `no-store`/`attachment` لملفات التحميل، تنظيف مسارات الخادم من رسائل الخطأ وحالة النظام، سقف لطابور الانتظار ومنع حذف مهام مدفوعة من السجل، وتخزين مؤقت لإصدار yt-dlp في فحص الصحة.
- فُصلت مكتبات React وframer-motion إلى مقاطع مستقلة في بناء Vite (الحزمة الرئيسية ~193 kB بدل ~504 kB قبل الضغط).

## متبقٍ للمشغّل

- ترقية `vutlo-db` إلى خطة مدفوعة قبل 2026-12-28 وإلا ستحذف Render قاعدة البيانات.
- الخلفية القديمة `vutlo.onrender.com` ما زالت تعمل بحساب آخر بكودها القديم، ولا تُستخدم في الموقع أو الملحق أو الفهرسة. عند ربط نطاق مخصص لاحقاً، تُحدَّث الروابط المعيارية مرة واحدة إليه.
- هوية المشغّل القانونية وبيانات الإفصاح تحتاج إدخال مالكها ومراجعة مختص؛ لا ادعاء امتثال قانوني كامل ولا أمان مطلق.
- LDAP/SSH غير متاحين على الخطة المجانية؛ مراقبة الأخطاء عبر سجلات Render فقط.
