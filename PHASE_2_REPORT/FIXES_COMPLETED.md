# FIXES_COMPLETED — إصلاحات Phase 2 المنفَّذة

> كل إصلاح أدناه موثَّق بـ: المشكلة الأصلية ← الملفات ← التغيير ← سبب الحل ← الاختبار ← النتيجة.
> لم يُعاد بناء المشروع، ولم تُحذف ميزة تعمل، ولم يتغير التصميم العام، ولم يُكتب أي سر في الكود أو السجلات.

---

## 1) SEC-13 — XSS عبر `/u/:id` (Content-Type من الرفاع)

- **المشكلة الأصلية:** `saveUpload()` كانت تخزّن `Content-Type` الذي يرسله العميل في `meta.mime`، و`serveHeaders()` كانت تعيده كما هو في رابط عام. رافع خبيث يستطيع رفع بايتات HTML باسم `.png` أو رفع `.html` والحصول على `text/html` في متصفح الضحية. كما كانت الترويسات تُرسَل قبل فحص الامتداد الآمن.
- **الملفات المتأثرة:** `server/services/uploadStore.js`، `server/routes/uploadRoutes.js`، `tests/uploadStore.test.js`.
- **التغيير:**
  - أُضيفت خريطة `MIME_BY_EXT` و`safeServeMime()` حتى يُشتق نوع الاستجابة من تطابق صارم بين التوقيع المكتشف والامتداد؛ عند أي تعارض يُعاد `application/octet-stream`.
  - تجاهل `contentType` القادم من الرفاع (يُقبل الاسم `_contentType` توافقياً فقط ولا يُخزَّن ولا يُعاد).
  - `serveHeaders()` تُضيف `Content-Security-Policy: sandbox; default-src 'none'; base-uri 'none'; form-action 'none'` وتبقي `nosniff` و`Content-Disposition` و`Cache-Control` القصير.
  - في `/u/:id` نُقل إرسال الترويسات إلى **بعد** فحص `isSafeToServe(rec.ext)`، مع إعادة تعيين `Content-Type` صراحةً.
- **سبب الحل:** مصدر نوع المحتوى أصبح بايتات الملف لا كلمة العميل، وحتى لو تسلّل محتوى نشط إلى ملف مُسموح له، الـCSP المعزول يمنع تشغيله. ترتيب الفحص يمنع إرسال أي ترويسة قابلة للاستغلال مع رفض 415.
- **الاختبار:** `npx vitest run tests/uploadStore.test.js`، وفحص حيّ على نسخة معزولة: رفع HTML، ورفع PNG بترويسة `text/html` ثم طلب `/u/:id`.
- **النتيجة:** **22/22 اختباراً ناجحاً**، منها بايتات PNG مع `Content-Type: text/html` وسجل قديم مسموم. حيّاً: HTML مرفوض بـ415، PNG تُقدَّم `image/png` مع ترويسة `sandbox` (13/13 فحصاً حياً).

## 2) SEC-02 — SSRF بعد إعادة توجيه 302 وDNS rebinding

- **المشكلة الأصلية:** `assertSafeHttpUrl()` كان يفحص الرابط مرة واحدة قبل تشغيل yt-dlp، ثم يتبع yt-dlp عمليات 302 ويحلّ DNS من جديد، فيمكن الانتقال إلى `127.0.0.1` أو `169.254.169.254` بعد الفحص. كان `YTDLP_PROXY` يُمرَّر مباشرةً دون أي تحقق إضافي.
- **الملفات المتأثرة:** `server/config/ssrfGuard.js`، `server/config/ssrfProxy.js` (جديد)، `server/services/ytdlpService.js`، `tests/ssrfProxy.test.js`.
- **التغيير:**
  - أُضيف `assertSafeTarget()` الذي يُعيد `{url, host, addresses}` ليستخدمها الوكيل في تثبيت الاتصال؛ `assertSafeHttpUrl()` بقي كواجهة متوافقة.
  - وكيل loopback محلي بمنفذ عشوائي ورمز عشوائي في الذاكرة (`timingSafeEqual`)؛ يفحص كل طلب HTTP وكل `CONNECT` منفرداً، يحذف رمز الوكيل من الترويسات قبل الإرسال، ويثبّت الاتصال على IP مُتحقَّق منه بدل إعادة حلّ DNS.
  - `YTDLP_PROXY` إن وُجد يعمل كمرحلة عليا **داخل** الوكيل المحلي بعد التحقق، فتبقى ميزة تجاوز حظر مراكز البيانات دون فتح SSRF.
  - `ytdlpService.js` يمرّر دائماً `--proxy <الوكيل المحلي>` عبر `getSsrfProxyUrl()`.
- **سبب الحل:** نقطة الفحص انتقلت من «الرابط الأول فقط» إلى «كل قفزة وكل اتصال»، مع IP pinning يمنع DNS rebinding؛ الرمز العشوائي يمنع استخدام الوكيل من عملية أخرى على المضيف.
- **الاختبار:** `npx vitest run tests/ssrfProxy.test.js` (4/4) + فحص حيّ لـ`/api/info` برابط داخلي و`file:///` (400/400).
- **النتيجة:** **4/4 اختبارات وحدة**، تغطي رفض قفزة داخلية، ورفض وكيل بلا رمز، ورفض `http://127.0.0.1:4010/`، والتحقّق من وسيط `buildYtdlpArgs()`؛ والفحص الحيّ رفض الرابطين بـ400.

## 3) SEC-04 / SEC-05 — تقارير أخطاء بلا موافقة، وسحب موافقة ناقص

- **المشكلة الأصلية:** فحص الموافقة كان في `main.jsx` فقط، فأي متصل مباشر أو `ErrorBoundary` يستطيع استدعاء `report()` قبل الموافقة. وكان `url` المرسَل هو `location.href` (قد يحوي رموزاً في query/hash). سحب الموافقة كان يحذف `vv-consent` فقط ويترك كوكي `vv-lang` الذي يقرأه `index.html` فيغيّر اتجاه الصفحة بلا موافقة.
- **الملفات المتأثرة:** `src/utils/errorReporter.js`، `src/utils/consent.js`، `src/pages/MyData.jsx`، `tests/errorReporter.test.js`، `tests/consentWithdrawal.test.js`.
- **التغيير:**
  - `report()` نفسه يستدعي `hasOptionalConsent()` ويعود مبكراً عند غيابها أو سحبها.
  - الحمولة ترسل `location.pathname` فقط (بلا query/hash).
  - `withdrawConsent()` تمسح `vv-consent` وكوكي `vv-lang` وتُطلق حدث `vv-consent`؛ زر `/my-data` يستخدمها.
- **سبب الحل:** بوابة الموافقة أصبحت عند نقطة الإرسال نفسها (defense in depth)، وأُزيلت البيانات الحساسة المحتملة من الحمولة، وسحب الموافقة أصبح شاملاً لكل أثر اختياري.
- **الاختبار:** `npx vitest run tests/errorReporter.test.js tests/consentWithdrawal.test.js`.
- **النتيجة:** **10/10 اختبارات ناجحة** (8 للإبلاغ + 1 للسحب + تغطية إضافية في الملفين).

## 4) SEC-01 / SEC-17 — `/api/schedule` يخزّن رابطاً خطيراً ويتجاوز الحدود

- **المشكلة الأصلية:** `scheduleDownload()` كانت متزامنة وتخزّن الرابط كما هو قبل أي تحقق؛ التحقق كان يحدث عند التنفيذ فقط. كانت تُمرَّر كل حقول جسم الطلب إلى خيارات yt-dlp، ولا يوجد سقف لعدد الجدولات ولا idempotency، و`/api/schedule` كان خارج حد `HEAVY_MAX_PER_MIN`، وفشل حفظ القاعدة كان يُبتلع بصمت.
- **الملفات المتأثرة:** `server/services/schedulerService.js`، `server/server.js`، `docs/API.md`، `tests/scheduleSecurity.test.js` (جديد)، وتعديل `tests/round2.test.js` و`tests/auditFixes.test.jsx` و`tests/schedulerCancel.test.js`.
- **التغيير:**
  - `scheduleDownload()` أصبحت `async` وتستدعي `assertUrl()` **قبل إنشاء السجل**؛ الرابط المخزَّن هو الرابط المُتحقَّق منه.
  - `restoreSchedules()` تُعيد فحص السجلات القديمة وتُعلّم غير الصالح منها `error` بدل تنفيذها.
  - سقف 20 جدولة معلّقة لكل ضيف، و`idempotencyKey` (حتى 128 حرفاً، TTL 10 دقائق) من ترويسة `Idempotency-Key`، وتسجيل فشل حفظ DB بدل ابتلاعه.
  - الروت ينتظر `await scheduleDownload()`، ويتحقق من `quality` و`format`، ويمرّر فقط الحقول المعروفة (`password`, `trimStart`, `trimEnd`, `subs`, `threads`) لا جسم الطلب كاملاً، ويضيف `/api/schedule` إلى `heavyLimiter`.
- **سبب الحل:** أصبح الرابط يُرفض قبل إنشاء أي سجل (لا يتحول إلى مهمة مؤجلة خطرة)، والسقف و Idempotency يمنعان الاستنزاف والتكرار، والقائمة البيضاء تمنع حقن خيارات yt-dlp، والحد الثقيل يمنع إغراق الجدولة.
- **الاختبار:** `npx vitest run tests/scheduleSecurity.test.js tests/schedulerCancel.test.js tests/round2.test.js tests/auditFixes.test.jsx` + فحص حيّ للروت.
- **النتيجة:** **54/54 اختباراً ناجحاً**. حيّاً: رابط غير صالح/internal وجودة/صيغة غير مدعومة كلها 400، ولا سجلات أُنشئت (0 قبل / 0 بعد)، و`Idempotency-Key` أعاد نفس المعرّف. تشغيل الفحص الحيّ مرتين أعاد 429 في المرة الثانية، ما يؤكد تفعيل `heavyLimiter`.

## 5) BUG-01 — ادعاء API بإزالة العلامة المائية

- **المشكلة الأصلية:** رسالة نجاح `/api/download` كانت تعد بـ«ستُزال العلامة المائية تلقائياً (TikTok/Reels/Shorts)» بينما لا يوجد كود يفعل ذلك.
- **الملفات المتأثرة:** `server/services/ytdlpService.js`، `tests/ytdlp.test.js`.
- **التغيير:** استُبدلت الرسالة بـ«سيُحمّل الفيديو بجودة المصدر المتاحة دون تعديل علامته المائية»، وأُضيف اختبار يمنع عودة الادعاء.
- **سبب الحل:** الواجهة تصف ما يفعله المحرك فعلياً فقط؛ لا وعود تسويقية بلا تنفيذ.
- **الاختبار:** `npx vitest run tests/ytdlp.test.js` (اختبار `BUG-01`).
- **النتيجة:** ناجح؛ ضمن **67/67** اختباراً في مجموعة ytdlp/الادعاءات/الأسرار/قاعدة البيانات.

## 6) ARCH-01 / SEC-03 — السقوط الصامت إلى قاعدة الذاكرة وتسريب تفاصيل الاتصال

- **المشكلة الأصلية:** `initDb()` كانت تعود إلى وضع الذاكرة في الإنتاج عند غياب `DATABASE_URL` أو فشل Prisma، وتطبع `e.message` الذي قد يحوي بيانات اعتماد الرابط.
- **الملفات المتأثرة:** `server/services/db.js`، `tests/dbFailClosed.test.js` (جديد).
- **التغيير:** في الإنتاج يرمي خطأ إقلاع واضحاً عند غياب الرابط أو فشل الاتصال، برسالة لا تحتوي تفاصيل Prisma؛ في التطوير يبقى الارتداد مع رسالة محذوفة التفاصيل عمداً.
- **سبب الحل:** الإنتاج لا يُقلع ببيانات مؤقتة دون علم المشغّل، ولا تُطبع أسرار محتملة في السجلات.
- **الاختبار:** `npx vitest run tests/dbFailClosed.test.js`.
- **النتيجة:** ناجح (ضمن 67/67)؛ يؤكد رفض الإقلاع وغياب طباعة `e.message`.

## 7) P0 — `ADMIN_JWT_SECRET` في النشر والتوثيق (Fail-Closed)

- **المشكلة الأصلية:** `render.yaml` لم يعلن سر الأدمن المستقل، فالإنتاج في Blueprint قد يقلع بسر احتياطي أو يفشل بلا توجيه واضح للمالك.
- **الملفات المتأثرة:** `render.yaml`، `DEPLOY.md`، `README.md`، `tests/deploySecrets.test.js` (جديد)؛ الفحص القائم في `server/config/security.js`.
- **التغيير:** أُضيف `- key: ADMIN_JWT_SECRET` مع `sync: false` (وكُتب تنبيه `DATABASE_URL`) دون أي قيمة سر، مع شرح أن غيابه في الإنتاج يوقف الإقلاع عمداً، وcommand لتوليد سر عشوائي في `DEPLOY.md`.
- **سبب الحل:** المالك يملأ السر في لوحة Render فقط؛ لا سر في المستودع ولا في السجلات، والفحص الأصلي في `security.js:78` يمنع الإقلاع بسر ضعيف.
- **الاختبار:** `npx vitest run tests/deploySecrets.test.js` + مراجعة `render.yaml`.
- **النتيجة:** ناجح (3/3)؛ يؤكد وجود المفتاحين بلا قيم، وأن `.env.example` يترك السر فارغاً.

## 8) P0 — إزالة الهوية القانونية النائبة من الواجهة

- **المشكلة الأصلية:** `[LEGAL NAME]` و`[REGISTERED ADDRESS]` و`[DPO...]` و`*.example` كانت تظهر حرفياً في الخصوصية والشروط وفهرس المستندات و«من نحن» والتوثيق.
- **الملفات المتأثرة:** `src/data/legal.js`، `src/pages/Legal.jsx`، `src/pages/About.jsx`، `LEGAL.md`، `README.md`، `DEPLOY.md`، `tests/claimsConsistency.test.js` (جديد).
- **التغيير:** `OPERATOR` يعرض اسم الخدمة `Vutlo` ونموذج التواصل `/contact` فقط، بلا عنوان أو بريد مُخترَع؛ صياغة «القانون المعمول به» تقول صراحة إنها لم تُحدَّد وأن مختصاً يراجعها قبل النشر؛ أُزيلت `[LEGAL NAME]` من الواجهة والتوثيق.
- **سبب الحل:** لا يُعرض على المستخدم طرف قانوني أو بريد غير موجود، ولا يُخترع قانون أو محكمة؛ البيانات الحقيقية تُضاف إلى المستند الرسمي من المالك بعد التحقق.
- **الاختبار:** `npx vitest run tests/claimsConsistency.test.js` + grep على `src/` و`public/`.
- **النتيجة:** ناجح؛ لا عناصر نائبة أو نطاقات `.example` في الواجهة (تبقى فقط في تقارير `AUDIT_REPORT/` كسجل تدقيق تاريخي وفي اختبارات وهمية للـURL).

## 9) P0 — تصحيح ادعاء الحساب/المزامنة السحابية

- **المشكلة الأصلية:** `features.js` كان يقول «محلياً، وسحابياً إذا سجّلت الدخول» / «in the cloud when signed in»، و`history.subtitle` في 10 لغات يعد بمزامنة سحابية، رغم أن المشروع ضيوف فقط بلا حسابات.
- **الملفات المتأثرة:** `src/data/features.js`، `src/locales/*.json` (10 ملفات)، `tests/claimsConsistency.test.js`.
- **التغيير:** أصبح النص «محلياً في هذا المتصفح فقط» / «On this device only — no account or cloud sync»، وترُجمت `history.subtitle` في اللغات العشر بعبارة «هذا المتصفح فقط».
- **سبب الحل:** الوصف أصبح مطابقاً للكود: `vv-history` في `localStorage`، لا `/api/auth/*` ولا سحابة.
- **الاختبار:** `npx vitest run tests/claimsConsistency.test.js` (يتحقق من كل ملفات اللغات).
- **النتيجة:** ناجح؛ لا ادعاء سحابة أو تسجيل دخول في الواجهة.

## 10) NPM audit — التنبيهات الخمسة

- **المشكلة الأصلية:** 5 findings (3 high + 2 moderate) في `body-parser`, `undici`, `vite`, `qs`, `postcss-selector-parser`.
- **الملفات المتأثرة:** `package-lock.json` فقط.
- **التغيير:** `npm audit fix` بدون `--force`، داخل نطاقات الإصدارات المسموحة أصلاً.
- **سبب الحل:** ترقيات تصحيحية ضمن العقد الحالي، بلا كسر توافق أو إضافة حزم.
- **الاختبار:** `npm audit` + lint + tests + build.
- **النتيجة:** `found 0 vulnerabilities`؛ التفاصيل في `PHASE_2_REPORT/NPM_AUDIT_RESULTS.md`.
