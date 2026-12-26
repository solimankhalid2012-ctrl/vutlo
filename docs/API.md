# Vutlo — Public REST API v2 (ضيوف فقط)

Base URL (dev): `http://localhost:4001/api`

فهرس حي مولّد من السيرفر: `GET /api/docs` — وهو الأحدث دائماً لأنه يُولَّد من تعريفات
السيرفر نفسها. **هذا الملف مرجع بشري كُتب يدوياً**، فأي تعارض بينه وبين `/api/docs`
أو الكود، يُعمل بـ`/api/docs`.

كل الأجسام JSON. الحد الأقصى لحجم الجسم `256kb` (`express.json`) — مسارا الرفع
والفحص `/api/upload` و`/api/lab/scan` لهما حدود خاصة تُركَّب قبل `express.json` (راجع `/api/docs`).

## الحدود (rate limits)

| النطاق | الحد الافتراضي | المتغيّر |
|---|---|---|
| `/api/*` (عدا `/api/health`) | 240 / دقيقة | `API_MAX_PER_MIN` |
| `POST` على `/api/info`, `/download`, `/playlist`, `/schedule`, `/convert`, `/compress`, `/gif` | 30 / دقيقة | `HEAVY_MAX_PER_MIN` |
| `/api/admin/login` | 5 / 15 دقيقة (+ سقف 25/IP) | `LOGIN_MAX_ATTEMPTS`, `LOGIN_IP_MAX_ATTEMPTS` |
| `/api/contact` | 5 / ساعة | `CONTACT_MAX_PER_HOUR` |
| `/api/rating` | 30 / 10 دقائق | `RATING_MAX_PER_10MIN` |
| `/api/upload`, `/api/gif-local` | 30 / 20 في الساعة | `UPLOAD_MAX_PER_HOUR`, `GIF_LOCAL_MAX_PER_HOUR` |
| `/api/bot/*` | حد `/api/*` العام + تقييد داخلي لكل محادثة | `BOT_MAX_PER_MIN` |

الحدود **لكل زائر** (`X-Guest-Id`، وإلا عنوانه المعلن من الوسيط)، فوقها سقف لكل عنوان IP
يساوي الحد × `SHARED_IP_FACTOR` (12). دخول الأدمن وحده يعتمد العنوان الموثوق مباشرة.

## المصادقة والملكية

- **لا تسجيل ولا دخول للجمهور.** لا توجد `/api/auth/*` ولا `/api/history` ولا نقاط.
- `X-Guest-Id: <uuid>` — معرّف عشوائي من `sessionStorage` (`vv-guest`). الخادم يقبل
  صيغة UUID فقط ويرفض أي قيمة أخرى. الغرض: حصر المهمة بتبويب صاحبها (منع IDOR).
- `/api/job/:id` و`DELETE /api/job/:id` و`/api/save-desktop` و`/api/convert|compress|gif`:
  صاحب التبويب أو الأدمن فقط؛ وإلا `403` برسالة «بدأت في تبويب آخر».
- الأدمن وحده يستخدم `Authorization: Bearer <admin token>` من `POST /api/admin/login`.
  التوكن موقّع بـ`ADMIN_JWT_SECRET` و`audience: "vutlo-admin"` وصالح 12 ساعة؛ أي توكن
  آخر (بما فيه `JWT_SECRET` القديم) مرفوض.
- `X-Lang: <code>` — لغة رسائل الخطأ. غيابها أو `ar` ⇒ العربية (الأصل)، وأي لغة أخرى ⇒ الإنجليزية.
- الجودة: لا قيود حسب الخطة — تُعرض الجودات التي يوفّرها المصدر (حتى `8K` إن وُجدت)،
  ولا توجد استجابة `402`.

## 1) معاينة الفيديو

```http
POST /api/info
{ "url": "https://www.youtube.com/watch?v=…" }
```
→ `{ id, title, uploader, duration, durationSec, thumbnail, extractor, formats[] }`

## 2) بدء تحميل

```http
POST /api/download
X-Guest-Id: 11111111-2222-4333-8444-555555555555
{
  "url": "string (required)",
  "quality": "144p|…|4320p",
  "format": "mp4|mp3|webm|mkv|gif",
  "password": "optional",
  "trimStart": "optional seconds",
  "trimEnd": "optional seconds",
  "subs": false,
  "threads": 8
}
```
→ `{ jobId, status: "queued", quality, format, message }`. التنفيذ في الخلفية،
بحدّ `MAX_CONCURRENT=4` عمليات متزامنة.

## 3) حالة المهمة والإلغاء

```http
GET    /api/job/:id      # مع X-Guest-Id؛ وللأدمن بالتوكن
DELETE /api/job/:id      # صاحب التبويب أو الأدمن فقط
```
→ `{ jobId, status, stage, progress, progressInfo, notice, fileUrl, fileName, size, error }`.
`status`: `queued|downloading|done|error|cancelled`. لا `userId` ولا مسارات قرص في الرد.
سجل المهمة يبقى ساعة بعد انتهائها، والملف `FILE_TTL_HOURS` (6 ساعات).

## 4) قائمة تشغيل / قناة

```http
POST /api/playlist { "url": "playlist or channel URL" }
```
→ `{ title, count, truncated, entries: [{ id, title, url, duration }] }`. تُقرأ أول
`PLAYLIST_MAX_ITEMS` (500) فقط، و`truncated: true` تعني أن القائمة أطول.

## 5) الجدولة

```http
POST /api/schedule
X-Guest-Id: <uuid>
Idempotency-Key: <اختياري، حتى 128 حرفاً>
{ "url": "https://example.com/v", "runAt": "2026-09-28T10:00:00.000Z", "format": "mp4", "quality": "1080p" }

GET    /api/schedules     # تبويب الضيف يرى مهامه فقط؛ الأدمن يرى الكل
DELETE /api/schedule/:id  # صاحب التبويب فقط (الأدمن: الكل)
```
يُتحقَّق من `url` (شكل + SSRF) **قبل إنشاء السجل**؛ الرابط الداخلي أو غير الصالح يُرفض بـ400 فوراً ولا يُخزَّن.
الحد الأقصى 30 يوماً مقدماً، و20 جدولة معلّقة لكل ضيف. المهام القديمة بلا مالك لا تُعرض للضيوف.
`Idempotency-Key` يعيد نفس السجل عند إعادة الطلب خلال 10 دقائق. 
`status: "done"` للجدولة تعني أن التحميل بدأ؛ تابع `jobId` عبر `/api/job/:id` حتى `fileUrl`.
كلمة سر الرابط لا تُعاد في أي رد ولا تُحفظ في القاعدة: جدولة محمية بكلمة سر تفشل برسالة واضحة إن أُعيد تشغيل الخادم قبل موعدها.

## 6) أدوات FFmpeg

```http
POST /api/convert   { "jobId": "job_…", "target": "mp4|mkv|webm|avi|mp3" }
POST /api/compress  { "jobId": "job_…", "crf": 28 }
POST /api/gif       { "jobId": "job_…", "start": 0, "duration": 3, "width": 480 }
```
حدود GIF: `start` 0-21600، `duration` 1-30، `width` 120-720 (تُقصّ تلقائياً)، `fps` 5-30،
`dither` من `none|bayer|heckbert|floyd_steinberg|sierra2|sierra2_4a|sierra3|burkes|atkinson`، `loop` 0=∞ أو 1-10، `speed` 0.25-4.
الطابور: `MAX_FFMPEG=2`، `FFMPEG_MAX_WAITING=6`، والباقي يُرفض برسالة واضحة.

## 7) الرفع والملفات

```http
POST /api/upload
X-File-Name: encodeURIComponent(name)
X-Guest-Id: <uuid>
Content-Type: <mime>
<body: raw bytes>

POST /api/gif-local   { "id": "string", "gif": {…} }
GET  /api/upload/:id  # تقرير المسح المخزّن
GET  /u/:id           # الملف نفسه، رابط عام مؤقت (7 أيام افتراضياً)
```
سقف واحد للجميع `UPLOAD_MAX_MB_GUEST` (افتراضي 50MB)؛ لا يوجد سقف «حساب» أعلى.
الملفات تخضع لمنظّف `UPLOAD_TTL_HOURS`.

## 8) التواصل والتشخيص والحقوق

```http
POST /api/contact       { "name": "…", "email": "…", "message": "…" }
POST /api/client-error  # تقرير خطأ المتصفح؛ لا يُرسل إلا بعد موافقة اختيارية، ويحوي المسار لا query/hash
GET  /api/rating        # { count, average, by: 1..5 }
POST /api/rating        { "stars": "1-5", "clientId": "8-64 chars" }
DELETE /api/rating      { "clientId": "8-64 chars" }   # سحب التقييم
GET  /api/health
GET  /api/docs
```

## 9) لوحة الأدمن (هوية واحدة)

```http
POST /api/admin/login        { "email": "…", "password": "…" }  ⇒ { token }
GET  /api/admin/stats        # إحصائيات حية من الذاكرة، بلا سجل مركزي
GET  /api/admin/jobs
GET  /api/admin/schedules
GET  /api/admin/messages
```
كل مسارات الأدمن ما عدا `/login` تتطلب `Authorization: Bearer <admin token>`.

## 10) البوتات

```http
POST /api/bot/telegram   # header: X-Telegram-Bot-Api-Secret-Token
GET  /api/bot/whatsapp   # GET verification: hub.mode=subscribe + hub.verify_token
POST /api/bot/whatsapp   # header: X-Hub-Signature-256 (يتطلب WHATSAPP_APP_SECRET)
```
بلا `WHATSAPP_APP_SECRET` يُقبل `hub.verify_token` في رابط الـcallback كمسار احتياطي.
كلا البوتين يردّ `200` فوراً ثم يعالج الرسالة، ويرسل رابط الملف تلقائياً عند الانتهاء
(الرابط المطلق من `PUBLIC_URL` ثم `VITE_SITE_URL`). كلاهما يحتاج HTTPS عاماً.

## 11) الخادم المنزلي (داخلي)

```http
GET  /api/helper/next       # الجهاز ينتظر طلباً (204 بعد 25 ثانية)
POST /api/helper/reply/:id  # رد الجهاز على دفعات
```
يتطلبان `X-Helper-Time` و`X-Helper-Signature` (Ed25519). مهام الجهاز معرّفها يبدأ بـ`job_h`،
و`GET /api/health` يعيد `home: true` أثناء اتصاله.

## أخطاء

```json
{ "error": "رسالة آمنة قابلة للعرض" }
```

- `4xx`: طلب المستخدم — رسالة مفصّلة بالعربية، أو بالإنجليزية حسب `X-Lang`.
- `5xx`: **لا** تُكشف تفاصيل داخلية؛ الرسالة للعملاء «خطأ داخلي في السيرفر».
- `404` على `/api/*`: يذكر الطريقة والمسار فقط.

## أمثلة cURL

```bash
# بدء تحميل كضيف
curl -X POST localhost:4001/api/download \
  -H 'Content-Type: application/json' \
  -H 'X-Guest-Id: 11111111-2222-4333-8444-555555555555' \
  -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ","quality":"720p","format":"mp4"}'

# متابعة المهمة من نفس التبويب
curl localhost:4001/api/job/job_xxx -H 'X-Guest-Id: 11111111-2222-4333-8444-555555555555'

# دخول الأدمن فقط (لا دخول للجمهور)
curl -X POST localhost:4001/api/admin/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"…"}'
```
