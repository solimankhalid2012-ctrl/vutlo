# VERCEL_DEPLOYMENT — نشر Vercel (2026-11-27)

## ما نُشر

- **المشروع:** `solimankhalid2012-ctrls-projects/vutlo` (أُنشئ بواسطة Vercel CLI).
- **النطاق:** `https://vutlo.vercel.app`
- **النشر المحدد:** `https://vutlo-1m2e0cmel-solimankhalid2012-ctrls-projects.vercel.app`
- **المعرف:** `dpl_5TZmBRF2mWvs9EWzWaEe6QZkk7kc`
- **الإعداد:** Vite (Build: `npm run build`، Output: `dist`)، Node تلقائي من Vercel.
- **ملاحظة CLI:** أول نشر لمشروع جديد يُعيَّن تلقائياً إلى Production حتى دون `--prod`؛ لم يُستخدم `--prod` صراحةً.

## تغييرات محلية قبل النشر

- `vercel.json`: أُضيف rewrite لـ`/u/:path*` (كان مفقوداً، وأصلاحات SEC-13 تخص هذا المسار) و rewrite أخير لـ`/(.*) → /index.html` لدعم SPA routes.
- `.vercelignore` جديد: يمنع رفع `.env`، `.env.local`، `deploy/.env.production.example`، `.vercel`، `node_modules`، `dist`،Reports، tests.
- `vercel link` أنشأ `.vercel/project.json` و`.env.local` (ب-token OIDC للـCLI)؛ كلاهما مستبعد من الرفع، ولم تُطبع أي قيمة سر.

## التحقق بعد النشر

| الفحص | النتيجة |
|---|---|
| `GET /` | 200 HTML |
| `GET /download` (SPA fallback) | 200 HTML |
| `GET /assets/index-B83tfJBy.js` | 200 `application/javascript`، 503531 bytes |
| `GET /favicon.svg` | 200 `image/svg+xml` |
| `GET /api/health` (rewrite إلى Render) | 200 `{"ok":true,...}` |
| `GET /u/does-not-exist` (rewrite جديد) | 404 JSON من الخادم الخلفي، لا 404 من Vercel ⇒ الـrewrite يعمل |
| الوصول العام دون bypass | 200 (لا حاجة لتوكن Vercel) |

بعد تعديل `render.yaml` أُعيد التحقق محلياً: `npm run lint` نظيف، `npm test -- --run` = 466/466، `npm run build` ناجح، `npm audit` = 0.

## تجهيز Render (قبل الدفع)

- `render.yaml`: `CLIENT_URL` أصبح `https://vutlo.vercel.app,https://vutlo.onrender.com` حتى يسمح CORS بنطاق Vercel، و`VITE_SITE_URL` أصبح `https://vutlo.vercel.app`.
- لا يوجد `RENDER_API_KEY` ولا Render CLI في البيئة، لذلك **لم تُضبط متغيرات Render برمجياً**.
- وُلّدت سرود محلية في ملف خارج المستودع:
  `C:\Users\PC\AppData\Local\Temp\opencode\vutlo-render-secrets.txt`
  (JWT_SECRET، ADMIN_JWT_SECRET، ADMIN_PASSWORD، ADMIN_PASS_HASH، وقيمة نائبة لـDATABASE_URL). القيم لم تُطبع ولم تُكتب في المستودع، وقيّدت صلاحيات الملف.
- `DATABASE_URL` يحتاج رابط قاعدة بيانات حقيقية من Render Postgres؛ لا يمكن اختراعه محلياً.
- أُزيل ملف عابر باسم `-w` أنشئ أثناء فحص Vercel.

## الحاجز الحرج

الواجهة المنشورة على Vercel تحتوي تعديلات Phase 2 (لأن الرفع من working copy). لكن **الخلفية على Render تشغّل كود GitHub `main` القديم**: تعديلات Phase 2 في working copy لم تُcommit/`push` بعد. لذلك:

- إصلاحات SEC-02 (SSRF proxy)، SEC-01/17 (schedule)، وSEC-13 (/u headers) **غير فعّالة على الخادم الخلفي الحيّ**.
- `/api/health` على Render يعيد `db:"memory"` ⇒ لا توجد قاعدة دائمة، ومع كود `db.js` الجديد سيرفض الإقلاع حتى يُضبط `DATABASE_URL`.
- `ADMIN_JWT_SECRET` و`DATABASE_URL` لم يُضبطا في Render بعد.

**لا ترفع الكود إلى main قبل ضبط أسرار Render**، وإلا سيمنع الفشل الآمن الجديد إقلاع الخدمة.

## ملاحظات إضافية

- canonical وJSON-LD و`sitemap.xml` و`robots.txt` ما زالت تشير إلى `https://vutlo.onrender.com`؛ لم تُغيَّر لأن قرار النطاق المعياري يحتاج تأكيداً.
- ربط GitHub بالمشروع فشل من CLI (صلاحية المستودع)؛ النشر الحالي من local working copy.
- لم يُوقف الخادم المحلي على 4010.
