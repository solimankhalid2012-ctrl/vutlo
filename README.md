# Vutlo — Smart Video Downloader

أداة تحميل فيديو Utility: الصق رابطاً من المنصات المعروفة (YouTube, TikTok, Instagram,
Facebook, X, Vimeo, Twitch, Reddit, Pinterest, Snapchat, LinkedIn, Dailymotion, SoundCloud…)
أو أي رابط يدعمه محرك `yt-dlp` → كشف محلي فوري → معاينة + اختيار الجودة المتاحة من المصدر
(حتى 8K **عندما يوفرها المصدر**) والصيغة **(MP4 / MP3 320kbps / WEBM / MKV / GIF)**.
العلامة المائية **غير مضمونة** حالياً (لا كود يزيلها — انظر حالة الأدوات أسفل الملف).

> **الاستخدام ضيوف فقط:** لا تسجيل ولا دخول ولا كلمات مرور ولا نقاط ولا سجل تحميلات
> مركزي. لوحة الأدمن منفصلة تماماً. أداة Utility — ليست شبكة اجتماعية.

## الموقع على جهازك

المسار الحالي على هذا الجهاز:

```
C:\Users\PC\Desktop\GitHub Projects\videovault-pro
```

الأوامر أدناه تفترض أنك في **جذر المستودع** (المجلد الذي يحتوي `package.json`).

## التشغيل

```powershell
cd "C:\Users\PC\Desktop\GitHub Projects\videovault-pro"
npm install
npm run db:setup   # مرة واحدة: يولّد عميل Prisma لـSQLite وينشئ الجداول
# كل شيء في نافذة واحدة (موصى به):
npm run dev:all
# أو في طرفية منفصلة:
npm run dev      # الواجهة على 5173
npm run server   # الباكند على 4001 (للتطوير المحلي فقط)
```

ثم افتح: <http://localhost:5173> — الـAPI على <http://localhost:4001>

> المنفذ يأتي من `.env` (`PORT=4001`) ويطابقه `vite.config.js` الذي يوجّه
> `/api` و`/files` إلى `4001`. الافتراضي في `server.js` هو `4001` أيضاً.
> إن غيّرت المنفذ، غيّره في المكانين. لتشغيل السيرفر على منفذ آخر: `$env:PORT=4010; npm run server`.

### متطلّبات التشغيل

- Node **22.12+** (تم التطوير والاختبار على `v24.18.0`)
- `yt-dlp` و`ffmpeg` في `PATH`، أو اضبط `YTDLP_BIN` و`FFMPEG_PATH` في `.env`
- قاعدة البيانات **اختيارية** (التقييمات والجدولات فقط): SQLite عبر `DATABASE_URL=file:./dev.db`، أو اتركها فارغة
- للإنتاج: `ADMIN_JWT_SECRET` مستقل عن `JWT_SECRET` (إلزامي)، و`ADMIN_PASS_HASH`، و`ADMIN_EMAIL`
- على Render: املأ هذه القيم في لوحة الخدمة (`sync: false`)؛ يوقف السيرفر إقلاعه إن غابت، ولا تُكتب أسرار في المستودع أو السجلات

> PWA: **غير مثبَّت بعد** — لا يوجد service worker، لذا التثبيت كتطبيق غير متاح
> على Chrome. ملف `manifest.json` والأيقونات جاهزة، والناقص هو
> `vite-plugin-pwa` (أو service worker يدوي). لذلك لا تُعلن الصفحة PWA كميزة متاحة.

## هوية الضيف والأدمن

| العنصر | التخزين | الغرض |
|---|---|---|
| `vv-guest` | `sessionStorage` | معرّف uuid عشوائي للتبويب، يُرسل كـ`X-Guest-Id` لمنع رؤية/إلغاء مهمة ضيف آخر. يمسح بإغلاق التبويب. |
| `vv-history` | `localStorage` | سجل التحميلات محلياً فقط؛ الخادم لا يكتب روابط التحميلات. |
| `vv-consent` | `localStorage` | قرار شريط الكوكيز؛ الخطوط وتقارير الأخطاء لا تُفعّل إلا بعد الموافقة. |
| `vv-admin-token` | `sessionStorage` | توكن الأدمن وحده، موقّع بـ`ADMIN_JWT_SECRET` و`audience:"vutlo-admin"`، صالح 12 ساعة. |

لا مسارات `/api/auth/*` ولا `/api/history` ولا `/login` ولا `/register`. صفحة
حقوق البيانات هي `/my-data` (تصدير JSON، حذف السجل المحلي، سحب التقييم، إعادة شريط الموافقة).

## محرّك التعرّف على الروابط

- الملف: `src/utils/detectors.js` — Regex محلّي بالكامل (بلا طلب شبكة)
- 14 منصة أساسية بأيقونات محلية + fallback عام لأي رابط يدعمه yt-dlp
- `guessThumbnail()` تجلب صورة YouTube مباشرة، والباقي عبر `POST /api/info`
- `suggestQuality()` اختيار جودة حسب سرعة الشبكة (ليس نموذج ذكاء اصطناعي)

## اللغات (10)

`ar, en, he, fr, es, de, tr, fa, ur, id` — التبديل فوري بدون reload، وRTL تلقائي
(`ar/he/fa/ur`)، والحفظ في `localStorage` (وكوكيز `vv-lang` بعد الموافقة)،
واكتشاف لغة المتصفح. `tests/locales.test.js` يتحقق من **تساوي المفاتيح بين اللغات**
لا من عددها. لغة غير مدعومة في التخزين ⇒ يعود تلقائياً إلى العربية بدل كسر المفاتيح.

## الإعلانات

**لا توجد إعلانات.** الموقع ad-free، و`public/ads.txt` يحتوي تعليقات فقط بلا
معرّفات وهمية. للعودة للإعلانات: ضع معرّف AdSense الحقيقي في `ads.txt`، وأضف
`VITE_ADSENSE_CLIENT`، وأضف بنية `<ins class="adsbygoogle">` في الصفحات المطلوبة.
(ملف `ads.txt` بمعرّف غير مطابق لحساب حقيقي قد يؤدّي إلى تعليق حساب AdSense.)

## الباكند

- `server/server.js` — Express + Helmet + CORS + RateLimit
  (لكل زائر: `API_MAX_PER_MIN=240` عام، `HEAVY_MAX_PER_MIN=30` للعمليات الثقيلة، وسقف أعلى لكل IP — `server/config/limits.js`،
  `LOGIN_MAX_ATTEMPTS=5/15min` **لدخول الأدمن فقط**، `CONTACT_MAX_PER_HOUR=5`)
- `server/middleware/guest.js` — يتحقق من `X-Guest-Id` (UUID فقط)
- `server/middleware/adminAuth.js` — توكن الأدمن بسر مستقل وجمهور `vutlo-admin`
- `server/services/ytdlpService.js` — `yt-dlp` للمعاينة والتحميل
  (حتى 16 اتصالاً عبر `aria2c` المرفق في `bin/` على Windows أو المثبّت في النظام،
  retries، MP3 بجودة 320kbps، `--continue` للاستئناف)؛ لا سجل مركزي
- `server/services/ffmpegService.js` — التحويل/الضغط/GIF مع طابور محدود
  (`MAX_FFMPEG=2` متوازٍ، و`FFMPEG_MAX_WAITING=6` منتظر، والباقي يُرفض بخطأ واضح)
- `server/services/db.js` — SQLite محلياً وPostgreSQL في الإنتاج عبر Prisma. بلا
  قاعدة، أو إن اختفت أثناء التشغيل، يكمل الخادم من الذاكرة مع تحذير في السجل: التنزيل لا يتأثر.
- `server/config/messages.js` — ترجمة رسائل الخطأ: الواجهة ترسل `X-Lang`، والعربية هي
  الأصل، وبقية اللغات تستلم الإنجليزية. رسالة جديدة بلا ترجمة تُفشل `tests/messages.test.js`.
- `MAX_CONCURRENT=4` لعمليات yt-dlp المتزامنة؛ ملكية المهام مرتبطة بمعرّف التبويب،
  ولا تُعرض إلا لصاحبها أو للأدمن.

## الاختبارات

```powershell
npm test              # كل الاختبارات
npm run test:server   # الخادم فقط (Node بلا jsdom — ثوانٍ)
npm run test:ui       # الواجهة (jsdom)
npm run lint
npm run csp:hashes    # بعد تعديل أي سكربت inline في index.html
```

`tests/server.live.test.js` يشغّل الخادم الحقيقي على منفذ حر ومجلد مؤقت. لا يحتاج أي
اختبار إلى شبكة أو yt-dlp.

## التوثيق

- `docs/API.md` — مرجع بشري للـREST (قد يتأخر عن الكود؛ عند التعارض اعتمد على `/api/docs`)
- `GET /api/docs` — فهرس **مُولَّد من السيرفر نفسه**، لذلك هو الأحدث دائماً
- `SECURITY.md` — سياسة الإبلاغ ونقاط القوة والحدود المعروفة
- `LEGAL.md` — خريطة البيانات والامتثال، والعناصر النائبة المتبقية
- `DEPLOY.md` — النشر على VPS عبر `deploy/setup-vutlo.sh`

## النشر

- الواجهة: **Vercel** — `npm run build` → مجلد `dist`
- الباكند: **Render** عبر `render.yaml` (حاوية Docker، الأمر `node server/server.js`)،
  أو VPS حسب `DEPLOY.md` و`deploy/setup-vutlo.sh`. أمر `npm run server` للتطوير المحلي.
- أضِف `VITE_SITE_URL=https://vutlo.vercel.app` في بيئة Vercel/Render
- متغيّرات مطلوبة على السيرفر: `JWT_SECRET`، `ADMIN_JWT_SECRET` (قيمة مختلفة)،
  `ADMIN_PASS_HASH` و`ADMIN_EMAIL` (راجع `.env.example`)
- روابط الملفات النسبية `/files/...` و`/u/...` تُحوَّل لمطلقة تلقائياً في الواجهة
  عند ضبط `VITE_API_URL` (عبر `fileUrl()` في `src/services/api.js`)

## توليد الأصول

```bash
node scripts/make-icons.mjs      # أيقونات PNG (16…512) + apple-touch-icon
node scripts/make-og-cover.mjs   # صورة المشاركة 1200×630
```

بلا تبعيات خارجية (المُرمِّز في `scripts/lib/png.mjs`).

## قانوني

حمّل فقط ما تملكه أو ما هو مرخّص لك. صفحات Privacy/Terms/Cookies/DMCA موجودة،
وصفحة `/my-data` تنفّذ حقوق الضيف. النصوص التشغيلية مبنية على GDPR كأساس دولي،
ولا تعرض هوية قانونية أو بريداً مُخترَعاً؛ هوية المشغّل الحقيقية والصياغة النهائية
**يضيفها المالك ويراجعها مختص قبل النشر**؛ «قانونية 100%» غير مضمونة. الموقع يستضيف ملفات تحميل مؤقتة
(6 ساعات) وملفات مرفوعة (7 أيام) على القرص — لا ادعاء بـ«لا استضافة».

## الخادم المنزلي (يوتيوب على الموقع المنشور)

يوتيوب وDailymotion يحجبان عناوين شركات الاستضافة ويعملان من اتصال عادي. شغّل على جهازك:

```powershell
npm run home      # أو نقرة مزدوجة على Vutlo-Home.cmd
```

ما دامت النافذة مفتوحة يحوّل الموقع إلى جهازك روابط هذه المواقع، وأي رابط آخر يرفضه
مصدره من الاستضافة. الاتصال صادر من جهازك فقط (لا منفذ مفتوح)، وموقّع بمفتاح في
`.vutlo-home.key` لا يغادره، والجهاز ينفّذ مسارات التنزيل وحدها. الملفات تمر من سرعة
الرفع عندك. إن أغلقته يستمر الموقع لبقية المواقع. التفاصيل: `server/services/homeLink.js`.

## حالة الأدوات (بدل قائمة "القادم" الوهمية)

| الأداة | الحالة |
|---|---|
| بوت Telegram | الكود جاهز ويرسل رابط الملف عند الانتهاء؛ يحتاج `TELEGRAM_BOT_TOKEN` و`TELEGRAM_WEBHOOK_SECRET` وHTTPS عاماً. لم يُجرَّب مع تيليجرام الفعلي |
| بوت WhatsApp | يتحقق من توقيع Meta (`WHATSAPP_APP_SECRET`) ويرسل رابط الملف؛ يحتاج حساب Meta حقيقياً. لم يُجرَّب مع واتساب الفعلي |
| الحفظ على سطح المكتب | محلي فقط: يظهر عند فتح الموقع من `localhost` |
| PWA / تثبيت كتطبيق | بلا service worker |
| QR |عبر `api.qrserver.com` (يرسل الرابط لطرف ثالث عند الطلب فقط) |
| مساعد AI |غير منفَّذ (لا يُعلن كميزة متاحة) |
| رفع لـ R2/S3 |الملفات محلية على القرص |
| SSE للتقدّم |polling كل 1.5s |
| حد الجودة حسب الخطة |أُزيل بالكامل — كل الجودات المتاحة من المصدر (حتى 8K إن وُجدت) للجميع |
| العلامة المائية |غير مضمونة (شارة ثابتة بلا كود إزالة) |
| تسجيل المستخدمين |أُلغي بالكامل — ضيوف فقط ولوحة أدمن منفصلة |
