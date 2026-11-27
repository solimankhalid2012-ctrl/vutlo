# NPM_AUDIT_RESULTS — مراجعة تنبيهات الحزم

## 1. الحالة قبل التدخل

`npm audit --json` أعاد **5 findings: 3 high + 2 moderate + 0 critical**، وكلها `fixAvailable: true`. لم يُستخدم `npm audit fix --force`.

| # | الحزمة | الإصدار المثبّت | الشدة | مباشرة؟ | المصدر | المستهلك الفعلي | التأثير | الإصدار الآمن |
|---:|---|---|---|---|---|---|---|---|
| 1 | `body-parser` | 1.20.8 | high | لا | GHSA-27r3-jxmh-p828 | `express@4.22.3` → `express.json()` / `express.raw()` في `server/server.js` | DoS ببايتات زائدة بعد جسم مضغوط (CVSS 7.5) | 1.20.9 |
| 2 | `undici` | 8.11.2 | high | لا | 8 تنبيهات (4 high + 4 moderate) أهمها GHSA-xjj6-f33q-929c وGHSA-4w7w-5xrc-9h26 | `jsdom@30.1.1` (dev/اختبارات فقط) | DoS، تجاوز TLS، تسميم cache عبر redirects | 8.13.1 |
| 3 | `vite` | 6.4.3 | high | نعم (devDependency) | GHSA-587h-7wmj-h5pm وغيرها | سيرفر التطوير وحزمة البناء | تنفيذ أوامر عبر launch-editor على Windows، خدمة ملفات خارج `server.fs.allow` | 6.4.6 |
| 4 | `qs` | 6.16.0 | moderate | لا | GHSA-6pq8-jhm2-2vcw | `express@4.22.3` و`body-parser` | `TypeError` غير معالج عند `arrayFormat:"comma"` مع `toString` غير قابل للاستدعاء | 6.16.2 |
| 5 | `postcss-selector-parser` | 6.1.4 | moderate | لا | GHSA-rj75-hqrm-r3gf | `tailwindcss@3.4.19` (build-time) | تعقيد تربيعي في تحليل المحددات ⇒ استهلاك CPU | 6.1.6 |

## 2. ما نُفّذ

- نُسخ احتياطي من `package.json` و`package-lock.json` إلى `C:\Users\PC\AppData\Local\Temp\opencode\phase2-backups\` قبل التعديل.
- `npm audit fix` (**بدون `--force`**) — غيّر **`package-lock.json` فقط**؛ لم يتغير `package.json`، ولم تتغير نطاقات `^`، ولم تُضَف حزم جديدة.
- النتيجة: `found 0 vulnerabilities`. الإصدارات المثبّتة بعد التحديث:
  `body-parser@1.20.9` · `undici@8.13.1` · `vite@6.4.6` · `qs@6.16.2` · `postcss-selector-parser@6.1.6`.
  أُزيلت حزمة `cssesc@3.0.0` لأن الإصدار الجديد من `postcss-selector-parser` لم يعد يعتمد عليها.

## 3. سبب اختيار الحل

كل التحديثات تقع داخل النطاقات المسموح بها أصلاً (`^6.4.3`، `^8.x`، `^6.1.4`)، أي أنها ترقية تصحيحية/صغيرة ضمن العقد الحالي، لا تغيير رئيسي ولا كسر توافق. لم تُحدَّث الحزم مباشرة في `package.json` لأنها إما ناقلة (transitive) أو أن النطاق الحالي يسمح بالإصدار الآمن بالفعل — تثبيت القفل هو التدخل الأصغر.

## 4. الاختبارات بعد التحديث

| الفحص | النتيجة |
|---|---|
| `npm audit` | **0 vulnerabilities** |
| `npm run lint` | نظيف |
| `npm test -- --run` | **29 ملفاً / 442 اختباراً ناجحاً** |
| `npm run build` | ناجح (485 وحدة، Vite 6.4.6) |

## 5. ملاحظات

- تنبيهات `allow-scripts` من npm تتعلق بـ`@prisma/client` و`@prisma/engines` و`esbuild` و`prisma`؛ هي إشعارات سلامة سلسلة توريد، **ليست** findings في `npm audit`، ولم يُمنح أي إذن جديد لها.
- `undici` و`postcss-selector-parser` و`vite` في مسار الأدوات/الاختبار، لكن عولجت أيضاً حتى لا تبقى ثغرات معلومة في المستودع.
- يجب إضافة `npm audit --audit-level=high` إلى CI (`ARCH-05`) لمنع عودة الثغرات؛ لم يُنشأ workflow جديد في هذه المرحلة ضمن نطاق الإصلاحات المطلوبة.
