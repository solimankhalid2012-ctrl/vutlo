/**
 * قائمة الميزات — مصدر واحد تستهلكه صفحتا Home و Features.
 *
 *سبب وجود الملف: كانت كل صفحة تحتفظ بنسختها، فظهرت ادعاءات
 * غير منفَّذة (مساعد AI، تطبيق PWA) بلغة واحدة فقط، بينما تعلن
 * الأخرى غيرها. الآن أي تصحيح هنا يسري على الصفحتين معاً.
 *
 * الشكل: [معرّف الأيقونة, عنوان, وصف, قيد التطوير؟]
 *   معرّف الأيقونة يطابق مفتاحاً في src/components/ui/FeatureIcon.jsx
 *   قيد التطوير = 1 ⇒ تُعرض بشارة "قريباً" ولا تُحسب في "متاح الآن".
 * قاعدة الصدق: لا تُعلن ميزة كـ live إلا نفّذها الكود فعلاً.
 *
 *مراجعة 2026-10: نُقلت ستّ ميزات من "متاح الآن" إلى "قريباً" بعد تدقيق
 * الكود لا الوصف:
 *   - بدون علامة مائية: لا كود يضمنها؛ شارة supportsNoWatermark ثابتة وتُدرج X
 *     الذي لا تُزال علامته أصلاً.
 *   - تحميل القنوات: يعمل عبر yt-dlp --flat-playlist لكنه غير مُختبر حيّاً ولا
 *     تذكره الواجهة (تذكر "قائمة تشغيل" فقط).
 *   - تحويل الصيغ: ‎/api/convert يعمل لكن لا واجهة للمستخدم (FormatPicker ميت)،
 *     فلا يجوز إعلانه كميزة ظاهرة.
 *   - مدير تحميلات: شريط تقدّم لمهمة واحدة فقط، بلا قائمة مهام نشطة ولا
 *     استئناف/إلغاء جماعي بعد إعادة تحميل الصفحة.
 *   - بوت Telegram: الكود كامل لكنه يشترط TELEGRAM_BOT_TOKEN + HTTPS عام،
 *     والخدمة على 127.0.0.1 لا يصلها Telegram ⇒ غير قابل للاستخدام قبل النشر.
 *   - رمز QR: يُولَّد من خدمة خارجية (api.qrserver.com) ⇒ تسريب الرابط لطرف
 *     ثالث وتعطّل بلا نت. البديل: توليد محلي.
 * لا تُرجَع أي منها إلى "متاح الآن" إلا بعد التنفيذ + اختبار حيّ.
 */
export const FEATURES = {
  ar: [
    ["no-watermark", "بدون علامة مائية", "TikTok وReels وShorts بجودة أصلية", 1],
    ["music", "MP3 بجودة 320kbps", "استخراج الصوت بنقرة واحدة", 0],
    ["list", "قوائم التشغيل", "تحميل Playlist كاملة بضغطة واحدة", 0],
    ["video", "تحميل القنوات", "أرشفة قناة كاملة عبر Playlist", 1],
    ["scissors", "قص قبل التحميل", "Trim & Download لأي مقطع", 0],
    ["captions", "دمج الترجمة", "دمج ملفات الترجمة في الفيديو", 0],
    ["film", "تحويل إلى GIF", "وقت البدء والمدة والعرض والإطارات والسرعة والتكرار", 0],
    ["compress", "ضغط الفيديو", "تصغير الحجم بدون فقدان ملحوظ", 0],
    ["convert", "تحويل الصيغ", "MP4 ↔ MKV ↔ WEBM ↔ AVI", 1],
    ["zap", "خيوط متوازية", "إعداد حتى 16 خيطاً للتنزيل المتوازي", 0],
    ["resume", "استئناف التحميل", "متابعة الملف الناقص بعد الانقطاع", 0],
    ["manager", "مدير تحميلات", "تتبّع حي لكل مهمة", 1],
    ["history", "سجل محفوظ", "محلياً في هذا المتصفح فقط", 0],
    ["share", "مشاركة الرابط", "أرسل رابط الفيديو من جهازك", 0],
    ["qr", "رمز QR", "صورة رمز لكل فيديو محمَّل", 1],
    ["theme", "ليلي / نهاري", "اختر الوضعين يدوياً", 0],
    ["lock", "روابط محمية", "دعم كلمة سر الفيديو", 0],
    ["clock", "جدولة التحميلات", "نفّذ التحميل في وقت لاحق", 0],
    ["code", "API عام", "REST موثّق للمطورين", 0],
    ["message", "بوت Telegram", "حمّل من داخل المحادثة", 1],
    ["globe", "10 لغات", "ترجمة كاملة + RTL", 0],
    ["phone", "تطبيق PWA", "تثبيت الموقع كتطبيق", 1],
    ["sparkles", "مساعد AI", "اقتراح أفضل جودة لجهازك", 1],
    ["bell", "تنبيهات فورية", "إشعار عند اكتمال التحميل", 1],
    ["gift", "نقاط ومكافآت", "للمستخدمين النشطين", 1],
    ["chat", "بوت WhatsApp", "تحميل عبر واتساب", 1],
    ["archive", "أرشيف ذكي", "نسخ احتياطية للروابط", 1],
  ],
  en: [
    ["no-watermark", "No watermark", "TikTok, Reels & Shorts in original quality", 1],
    ["music", "320kbps MP3", "One-click audio extraction", 0],
    ["list", "Playlists", "Whole playlist in one click", 0],
    ["video", "Channels", "Archive a full channel as a playlist", 1],
    ["scissors", "Trim & download", "Cut any segment first", 0],
    ["captions", "Subtitle merge", "Merge subtitle files into the video", 0],
    ["film", "GIF maker", "Start, duration, width, fps, speed & loop", 0],
    ["compress", "Compressor", "Smaller size, same look", 0],
    ["convert", "Format convert", "MP4 ↔ MKV ↔ WEBM ↔ AVI", 1],
    ["zap", "Parallel threads", "Configure up to 16 threads", 0],
    ["resume", "Auto-resume", "Continue an incomplete file after drops", 0],
    ["manager", "Download manager", "Live per-job tracking", 1],
    ["history", "Saved history", "On this device only — no account or cloud sync", 0],
    ["share", "Share link", "Send the video link from your device", 0],
    ["qr", "QR code", "A scannable image per downloaded video", 1],
    ["theme", "Dark / light", "Pick either theme, manually", 0],
    ["lock", "Password links", "Protected videos OK", 0],
    ["clock", "Scheduler", "Run downloads later", 0],
    ["code", "Public API", "Documented REST for developers", 0],
    ["message", "Telegram bot", "Download in-chat", 1],
    ["globe", "10 languages", "Full i18n + RTL", 0],
    ["phone", "PWA app", "Install the site as an app", 1],
    ["sparkles", "AI assistant", "Suggests the best quality for your device", 1],
    ["bell", "Push alerts", "Notify on completion", 1],
    ["gift", "Points & rewards", "For active users", 1],
    ["chat", "WhatsApp bot", "Download via chat", 1],
    ["archive", "Smart archive", "Link backups", 1],
  ],
};

/** قائمة بلغة معيّنة مع fallback إنجليزي لبقية اللغات. */
export const featureList = (lang) => FEATURES[lang] || FEATURES.en;

/** المتاح فعلاً الآن فقط (بدون "قريباً"). */
export const liveFeatures = (lang) => featureList(lang).filter((f) => !f[3]);
