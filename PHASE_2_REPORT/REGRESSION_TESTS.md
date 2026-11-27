# REGRESSION_TESTS — سجل الاختبارات الشاملة

تاريخ التشغيل النهائي: **2026-11-27** (بعد كل تعديلات Phase 2، بما فيها توثيق README/DEPLOY).
بيئة التشغيل: المشروع نفسه على Windows، Node 24، Vitest 5.0.3، Vite 6.4.6.
الخادم الأصلي على `http://127.0.0.1:4010` **لم يُوقف** طوال العمل.

## 1) الدورة الكاملة (نهائية)

| الأمر | النتيجة | ملاحظات |
|---|---|---|
| `npm run lint` | ✅ نظيف | صفر أخطاء وصفر تحذيرات بعد إزالة 3 متغيرات غير مستخدمة |
| `npm test -- --run` | ✅ **35 ملفاً / 466 اختباراً ناجحاً** | من 442 قبل تعديلات Phase 2 ⇒ +24 اختباراً جديداً/معدّلاً |
| `npm run build` | ✅ ناجح | 485 وحدة، Vite 6.4.6، لا أخطاء بناء |
| `npm audit` | ✅ `found 0 vulnerabilities` | لم يُستخدم `--force`؛ التفاصيل في `NPM_AUDIT_RESULTS.md` |
| `node csp-live-check.mjs http://127.0.0.1:4010` | ✅ **12/12** | كل سكربتات inline مسموحة، `unsafe-inline` غائب، HSTS/nosniff/Referrer/Frame/X-Powered-By مضبوطة |
| `GET /api/health` على 4010 | ✅ `ok:true`, `db:"sqlite"`, `ytdlp.ok:true` | الخادم الأصلي ما زال يعمل |

## 2) اختبارات كل إصلاح على حدة

| الإصلاح | الأمر | النتيجة |
|---|---|---|
| SEC-13 XSS/Content-Type | `npx vitest run tests/uploadStore.test.js` | ✅ **22/22** |
| SEC-02 SSRF/Proxy | `npx vitest run tests/ssrfProxy.test.js` | ✅ **4/4** |
| SEC-04/05 الموافقة | `npx vitest run tests/errorReporter.test.js tests/consentWithdrawal.test.js` | ✅ **10/10** |
| SEC-01/17 الجدولة | `npx vitest run tests/scheduleSecurity.test.js tests/schedulerCancel.test.js tests/round2.test.js tests/auditFixes.test.jsx` | ✅ **54/54** |
| BUG-01 + P0 + قاعدة البيانات | `npx vitest run tests/dbFailClosed.test.js tests/deploySecrets.test.js tests/claimsConsistency.test.js tests/ytdlp.test.js` | ✅ **67/67** |

## 3) فحوص API حيّة

لأن الخادم على 4010 يعمل بكود ما قبل التعديلات (عملية `node` بدون مراقب)، شُغّلت نسخة ثانية **معزولة** من الكود الحالي على المنفذ 4011 بقاعدة/download dir منفصلين، ثم أُوقفت بعد الفحص. سكربت الفحص محفوظ في:
`C:\Users\PC\AppData\Local\Temp\opencode\phase2-live-check.mjs`

| الفحص | النتيجة |
|---|---|
| `/api/health` | 200، `ok:true` |
| `/api/schedule` برابط `not-a-url` | 400، بلا سجل |
| `/api/schedule` بـ`http://127.0.0.1:4011/api/health` (SSRF) | 400، بلا سجل |
| `/api/schedule` بجودة `evil` أو صيغة `exe` | 400/400 |
| عدد السجلات قبل/بعد الرفض | 0 / 0 |
| `Idempotency-Key` مرتين | نفس `id` |
| `/api/info` برابط داخلي و`file:///` | 400 / 400 |
| رفع `evil.html` بمحتوى سكربت | 415 (مرفوض أصلاً) |
| رفع PNG بترويسة `text/html` ثم `/u/:id` | 200، `Content-Type: image/png`، CSP `sandbox` |
| `/api/admin/overview` بلا توكن | 401 |
| **المجموع** | **13/13 PASS** |

**ملاحظة على الحدّ الثقيل:** عند إعادة تشغيل السكربت للمرة الثانية على نفس المنفذ، رجعت طلبات `/api/info` بـ**429** بدل 400؛ هذا سلوك متوقّع ويؤكد أن `/api/info` (وبقية المسارات الثقيلة) يخضع لحد `HEAVY_MAX_PER_MIN`. أُعيد التشغيل بعد إقلاع نسخة نظيفة فصار 13/13. لم يُغيَّر الكود بين التشغيلين.

## 4) ما لم يُختبر حيّاً

- transfer/TLS أمام Render (يبقى مسؤولية المالك/المنصة).
- yt-dlp ضد منصات خارجية فعلية (الاختبارات تتحقق من بناء الوسائط والفحص، لا من تنزيل محتوى حقيقي).
- وكيل `YTDLP_PROXY` حقيقي مع مزوّد خارجي (اختُبر منطق المرحلة العليا بوحدات الاختبار).

## 5) ملاحظات التحقق

- اختبار `tests/dbFailClosed.test.js` يفحص مصدر `db.js` لأن محاكاة فشل Prisma داخل العملية الواحدة غير موثوقة؛ يؤكد وجود رمز الفشل الآمن وغياب طباعة `e.message` في مسار الإنتاج.
- اختبار `tests/deploySecrets.test.js` يفحص `render.yaml` و`.env.example` ومصدر `security.js`؛ لا يقرأ أو يطبع أي سر.
- لا توجد أسرار في أي سجل اختبار أو ملف تقرير.
