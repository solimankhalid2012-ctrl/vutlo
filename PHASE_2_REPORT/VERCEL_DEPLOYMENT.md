# VERCEL_DEPLOYMENT — نشر Vutlo (2026-11-28)

## الواجهة على Vercel

- **المشروع:** `solimankhalid2012-ctrls-projects/vutlo`
- **النطاق الإنتاجي:** `https://vutlo.vercel.app`
- **أحدث نشر:** `dpl_8qc4YF61ajjMP5WDYjFZA79gUYgW`
  `https://vutlo-jnfsodwul-solimankhalid2012-ctrls-projects.vercel.app`
- **الإعداد:** Vite (`npm run build` → `dist`)، rewrites إلى الخلفية الجديدة على Render.
- **ملاحظة CLI:** أول نشر للمشروع عُيّن إلى Production تلقائياً؛ النشر الأخير استخدم `--prod --yes` صراحةً.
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

- `prisma/schema.postgres.prisma`: نسخة من المخطط بمزوّد `postgresql` (مخطط التطوير SQLite لم يتغيّر).
- `Dockerfile`: توليد عميل Prisma بمخطط PostgreSQL في مرحلة البناء، نسخ العميل وCLI إلى صورة التشغيل، وتطبيق `prisma db push --skip-generate` عند الإقلاع قبل تشغيل السيرفر.
- `.dockerignore` جديد يمنع دخول `.env*` و`.git` و`node_modules` و`dist` و`downloads` وreports/tests إلى سياق البناء.

## التحقق

- محلياً بعد التغييرات: `npm run lint` نظيف، `npm test -- --run` = 466/466 في 35 ملفاً.
- `GET /` و`/download` = 200 HTML، `/favicon.svg` = 200، `/u/does-not-exist` = 404 من الخلفية، و`/api/health` عبر Vercel يعيد بيانات الخادم الجديد (إصدار yt-dlp `2026.11.23` بدل القديم `2026.08.19`).
- قبل دفع Phase 2 كانت الخلفية الجديدة تُشغّل كود `main` القديم فكانت تُظهر `db:"memory"` رغم وجود `DATABASE_URL`؛ بعد الدفع وإعادة النشر يُتوقّع `db:"postgres"`.

## متبقٍ للمشغّل

- ترقية `vutlo-db` إلى خطة مدفوعة قبل 2026-12-28 وإلا ستحذف Render قاعدة البيانات.
- الخلفية القديمة `vutlo.onrender.com` ما زالت تعمل بكودها القديم؛ ملحق Chrome وcanonical/sitemap/robots ما زالت تشير إليها. لم تُغيَّر روابطها لأن قرار النطاق المعياري/الإصدار خارج نطاق هذا النشر.
- هوية المشغّل القانونية وبيانات الإفصاح تحتاج إدخال مالكها ومراجعة مختص؛ لا ادعاء امتثال قانوني كامل ولا أمان مطلق.
- LDAP/SSH غير متاحين على الخطة المجانية؛ مراقبة الأخطاء عبر سجلات Render فقط.
