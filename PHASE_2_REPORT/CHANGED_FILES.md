# CHANGED_FILES — ملفات Phase 2

المقارنة مع نسخة ما قبل Phase 2 في `C:\Users\PC\AppData\Local\Temp\opencode\phase2-backups\` (وليست مقارنة بـHEAD؛ كان working copy يحتوي بالفعل على 129 ملفاً معدّلاً قبل Phase 2).

## 1) ملفات معدّلة داخل Phase 2

### أمان الخادم
| الملف | الإصلاح |
|---|---|
| `server/config/ssrfGuard.js` | SEC-02 — `assertSafeTarget()` مع إعادة العناوين للـIP pinning، وواجهة قديمة متوافقة |
| `server/services/ytdlpService.js` | SEC-02 استخدام الوكيل المحلي؛ BUG-01 تصحيح رسالة العلامة المائية |
| `server/routes/uploadRoutes.js` | SEC-13 فحص الامتداد قبل الترويسات وإعادة تعيين Content-Type |
| `server/services/uploadStore.js` | SEC-13 `safeServeMime()`، تجاهل MIME القادم من الرفاع، CSP sandbox |
| `server/services/schedulerService.js` | SEC-01/17 تحقق قبل creation، سقف/idempotency، إعادة فحص الاستعادة، تسجيل فشل DB |
| `server/server.js` | SEC-01/17 `await`، تحقق quality، قائمة بيضاء بالخيارات، حد ثقيل على `/api/schedule` |
| `server/services/db.js` | ARCH-01/SEC-03 فشل مغلق في الإنتاج بلا طباعة أسرار |

### جديد
| الملف | الغرض |
|---|---|
| `server/config/ssrfProxy.js` | وكيل loopback مُتحقَّق لكل طلبات yt-dlp |

### الواجهة والخصوصية
| الملف | الإصلاح |
|---|---|
| `src/utils/errorReporter.js` | SEC-04 بوابة الموافقة داخل `report()`، مسار بلا query/hash |
| `src/utils/consent.js` | SEC-05 `withdrawConsent()` يمسح `vv-lang` ويُطلق حدثاً |
| `src/pages/MyData.jsx` | ربط زر سحب الموافقة بالدالة الجديدة |
| `src/data/legal.js` | P0 إزالة العناصر النائبة، صياغة بلا قانون/محكمة مُخترَعة |
| `src/pages/Legal.jsx` | P0 عرض «المشغّل: Vutlo» بلا عنوان وهمي |
| `src/pages/About.jsx` | P0 «المشغّل» بدل «المشغّل القانوني» |
| `src/data/features.js` | P0 سجل محلي فقط، بلا حساب/سحابة |
| `src/locales/{ar,de,en,es,fa,fr,he,id,tr,ur}.json` | P0 ترجمة `history.subtitle` إلى «هذا المتصفح فقط» |

### النشر والتوثيق
| الملف | الإصلاح |
|---|---|
| `render.yaml` | P0 `ADMIN_JWT_SECRET` و`DATABASE_URL` بـ`sync:false` وتنبيهات |
| `DEPLOY.md` | قسم Render Blueprint + فشل آمن + تنظيف وصف العناصر النائبة |
| `README.md` | متطلبات الإنتاج/Aسرار + تنظيف وصف العناصر النائبة |
| `LEGAL.md` | هوية غير مؤكدة، تواصل عبر `/contact`، لا قانون مُخترَع |
| `docs/API.md` | توثيق `/api/schedule`: تحقق قبل creation، 20/ضيف، idempotency، حد ثقيل، تقارير الأخطاء |
| `package-lock.json` | npm audit fix (الإصدارات الآمنة داخل النطاقات الحالية) |

## 2) ملفات اختبار جديدة

| الملف | يغطي |
|---|---|
| `tests/uploadStore.test.js` (عُدّل) | SEC-13 — 22 حالة |
| `tests/ssrfProxy.test.js` | SEC-02 — 4 حالات |
| `tests/errorReporter.test.js` (عُدّل) | SEC-04 |
| `tests/consentWithdrawal.test.js` | SEC-05 |
| `tests/scheduleSecurity.test.js` | SEC-01/17 — رفض قبل creation، سقف، idempotency |
| `tests/dbFailClosed.test.js` | ARCH-01/SEC-03 |
| `tests/deploySecrets.test.js` | أسرار Render |
| `tests/claimsConsistency.test.js` | P0 الادعاءات والعناصر النائبة |
| `tests/round2.test.js`, `tests/auditFixes.test.jsx`, `tests/schedulerCancel.test.js` (عُدّلت) | توافق `scheduleDownload()` Async وعناوين IP عامة |
| `tests/ytdlp.test.js` (عُدّل) | BUG-01 |

## 3) تقارير Phase 2

`PHASE_2_REPORT/FIXES_COMPLETED.md` · `SECURITY_REMEDIATION.md` · `P0_REMEDIATION.md` · `NPM_AUDIT_RESULTS.md` · `REGRESSION_TESTS.md` · `UNRESOLVED_ISSUES.md` · `CHANGED_FILES.md` · `FINAL_PHASE_2_REPORT.md`

## 4) ما لم يتغير

- لم يتغير `package.json` في Phase 2 (تعديلات الوصف/الكلمات المفتاحية كانت موجودة قبل Phase 2).
- لم يتغير `prisma/schema.prisma`، ولا مخطط قاعدة البيانات، ولم تُنشأ migrations.
- لم تُحذف ميزة تعمل، ولم يتغير التصميم العام أو مسارات API الحالية.
- لم يُكتب أي سر حقيقي في أي ملف؛ `render.yaml` و`.env.example` يتركان القيم فارغة.
