# PROJECT_OVERVIEW — نظرة عامة على مشروع Vutlo

> توثيق الوضع الحالي كما وُجد أثناء التدقيق (27 نوفمبر 2026). هذا الملف وصفي فقط؛ لم تُجرَ أي إصلاحات ضمن هذه المرحلة.

## 1. طبيعة المشروع

Vutlo تطبيق ويب لتحليل روابط الفيديو وتنزيلها عبر `yt-dlp`، مع أدوات تحويل محلية عبر `FFmpeg`. يعمل بنموذج **ضيوف بلا حسابات**: لا تسجيل، لا كلمات مرور، ولا توكن عام. هوية الضيف هي UUID محلي في `sessionStorage` يُرسل كترويسة `X-Guest-Id` لغرض ملكية المهام فقط. لوحة الأدمن معزولة بتوكن منفصل.

## 2. الحجم والبنية (عدّ فعلي من git)

| المساحة | عدد الملفات |
|---|---:|
| `src/` | 99 |
| `tests/` | 32 |
| `public/` | 29 |
| `server/` | 29 |
| `extension/` | 8 |
| `scripts/` | 7 |
| `deploy/` | 7 |
| مجلدات/ملفات جذرية أخرى | 27 |
| **الإجمالي** | **238** |

حالة git وقت التدقيق: **129 ملفاً معدَّلاً** و**18 محذوفاً** و**18 غير متتبَّع** (منها مجلد `AUDIT_REPORT/`)، أي 165 إدخالاً في `git status`، وعمليات حذف في مساحة العمل (`server/routes/authRoutes.js`، صفحات الدخول، `deploy/nginx.conf`، `deploy/videovault.service`، و4 سكربتات قديمة). لا توجد commit جديد لهذا العمل.

## 3. الواجهة (Frontend)

- **React 18.3.1 + Vite 6.4.3 + React Router 7.18.4**، تنسيق **Tailwind 3.4.4**، حركة **Framer Motion 11**، عناوين **react-helmet-async**.
- **10 لغات** في `src/locales/{ar,en,he,fr,es,de,tr,fa,ur,id}.json` مع RTL تلقائي للعربية والعبرية والفارسية والأردية (`src/context/LangContext.jsx`).
- إدارة الوضع الليلي/النهاري في `src/context/ThemeContext.jsx` (حفظ `vv-theme`)، والمكوّن `src/components/common/ThemeToggle.jsx`.
- الموافقة على التخزين غير الضروري في `src/utils/consent.js` مع مفتاح `vv-consent`.
- الطبقات: `components/common` (هيدر/فوتر/شعار/قوائم)، `components/downloader`، `components/lab`، `components/ui`، `pages`، `layouts`، `services` (طبقة API)، `data` (ميزات/مقالات/نصوص قانونية)، `config` (مواقع وأدوات).

### المسارات المؤكدة في `src/routes/AppRoutes.jsx`

`/`، `/:lang`، `/download`، `/lab`، `/history`، `/features`، `/about`، `/contact`، `/privacy`، `/terms`، `/cookies`، `/dmca`، `/my-data`، `/legal`، `/blog`، `/blog/:slug`، `/admin/login`، `/admin`، ومسار بديل يعيد التوجيه إلى `/`.

استُخدم المتصفح لفحص المسارات على الخادم الحي: كل المسارات العامة فتحت محتوى فعلياً، و`/admin` أعاد إلى `/admin/login` عند غياب التوكن، والمسار غير المعروف أعاد إلى `/`.

## 4. الخلفية (Backend)

- **Express 4.19.2** مع `helmet` و`cors` و`express-rate-limit` و`jsonwebtoken` و`dotenv`.
- نقطة الدخول `server/server.js`، والخدمات تحت `server/services/` (yt-dlp، ffmpeg، جدولة، رفع، فحص ملفات، استبقاء، قاعدة بيانات، تلغرام، واتساب، حفظ على سطح المكتب).
- المسارات المقسّمة: `server/routes/{adminRoutes,ratingRoutes,uploadRoutes,labScanRoutes}.js`.
- Middleware: `server/middleware/guest.js` (تحقق UUID) و`server/middleware/adminAuth.js` (توكن بجمهور `vutlo-admin`).
- التهيئة الأمنية: `server/config/{csp,security,ssrfGuard,rateKeys,webhooks,passwords,trustProxy}.js`.
- `/api/docs` على الخادم الحي يعرض الإصدار `2.0.0-guest` و**23 نقطة API** ويرفع حد الرفع للضيف `50MB`.

### أهم نقاط API (من `/api/docs`)

`POST /info`، `POST /download`، `GET|DELETE /job/:id`، `POST /save-desktop`، `POST /playlist`، `POST /schedule`، `GET /schedules`، `DELETE /schedule/:id`، `POST /convert`، `POST /compress`، `POST /gif`، `GET|POST|DELETE /rating`، `POST /contact`، `GET /bot/whatsapp`، `POST /bot/telegram`، `GET /health`، `POST /upload`، `GET /upload/:id`، `POST /gif-local`، `GET /u/:id`.

الحدود المعلنة في `/api/docs`: `/api` = 120/دقيقة، `info|download|playlist` = 15/دقيقة، دخول الأدمن = 5/15 دقيقة، التواصل = 5/ساعة، التقييم = 30/10 دقائق.

## 5. البيانات والتخزين

- **Prisma 5.15 + SQLite** (`prisma/schema.prisma`) مع نماذج `User` (قديم/غير مستخدم في وضع الضيوف)، `Download`، `ScheduledTask`، `Rating`. ملف `dev.db` محلي.
- `server/services/db.js` يعمل بذاكرة احتياطية عند تعذّر Prisma، ويطبّق استبقاءً زمنياً؛ `server/services/retention.js` يشغّل تنظيفاً دورياً.
- حالة الواجهة: `sessionStorage` (`vv-guest`، `vv-admin-token`، `vv-history`) و`localStorage` (`vv-theme`، `vv-consent`).
- ملفات الرفع تُخزَّن محلياً برابط عام مؤقت (`server/services/uploadStore.js`) مع TTL مُعلن 168 ساعة وملفات التنزيل TTL 6 ساعات.
- الرسائل ولوحة الأدمن في الذاكرة (`app.locals.messages`) لا في قاعدة.

## 6. العمليات الخلفية والوسائط

- `yt-dlp` خارجي يوفّر معلومات الفيديو والتنزيل؛ طابور بحد تزامن `MAX_CONCURRENT=4` افتراضياً.
- `ffmpegService.js` يتحكم بالتحويل/الضغط/GIF بحد تزامن `MAX_FFMPEG=2` وطابور انتظار `FFMPEG_MAX_WAITING=6`.
- `schedulerService.js` يستعيد الجدولات من القاعدة عند الإقلاع، ويطبّق ملكية الضيف عند الإلغاء.
- `retention.js` ينظّف الملفات والسجلات القديمة دورياً.
- تكاملات خارجية اختيارية: Telegram، WhatsApp، Google Fonts، و`api.qrserver.com` لتوليد QR، و`/api/client-error` لتقارير الأخطاء.

## 7. الأدوات والنشر

- السكربتات: `dev`، `build`، `preview`، `server`، `dev:all`، `lint`، `test`، `check:csp`، `check:browser`، `format`.
- الاختبارات: Vitest 5 + jsdom + Testing Library، 29 ملفاً و442 اختباراً ناجحاً وقت التدقيق.
- النشر: `render.yaml`، `Dockerfile`، `vercel.json`، `deploy/setup-vutlo.sh`، `deploy/.env.production.example`. ملفان قديمان (`deploy/nginx.conf`، `deploy/videovault.service`) محذوفان في مساحة العمل. مجلد `.github/` يحوي سير عمل واحداً فقط هو `workflows/keepalive.yml`، ولا يوجد CI للاختبارات (يُفحص تفصيلياً في `PERFORMANCE_AUDIT.md`).
- الخادم تحت التدقيق يعمل على `http://127.0.0.1:4010/`، `/api/health` يعيد `ok:true, db:"sqlite"`، ولم يُوقف الخادم أثناء التدقيق.

## 8. طريقة التدقيق والقيود

- فحص ثابت لكل الملفات ذات الصلة + تشغيل lint/test/build فعلياً + فحص حي لكل صفحة ومسار عبر المتصفح المدمج + فحص نقاط API محلياً.
- **لم تُنفَّذ أي هجمات** على منصات خارجية أو خدمات لا نملكها، ولم تُطبع أي قيم أسرار.
- **لم يُجرَ أي إصلاح**، ولم يُغيَّر المخطط أو التصميم، ولم تُحذف ملفات.
- نتيجة فحص `POST /api/schedule` بمدخل غير صالح أنشأت سجلاً تجريبياً واحداً في قاعدة التطوير (`sch_mwzgo9a8_4qvd`)؛ لم تُحذف التزاماً بقاعدة «عدم تغيير البيانات»، وهي موثّقة في `BUGS_REPORT.md`.
