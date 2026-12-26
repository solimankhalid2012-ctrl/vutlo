// ─────────────────────────────────────────────
// config/messages.js — ترجمة رسائل الخادم المعروضة للزائر
//
// الكود يكتب الرسائل بالعربية (الأصل)، والواجهة بعشر لغات. بلا هذه الطبقة كان
// مستخدم الواجهة الإنجليزية/الفرنسية… يستلم كل خطأ بالعربية. اللغات غير
// العربية تستلم الإنجليزية، كما تفعل بقية نصوص الواجهة غير المترجمة.
//
// tests/messages.test.js يفشل إن أُضيفت رسالة معروضة بلا ترجمة هنا.
// ─────────────────────────────────────────────
export const EN = {
  // روابط
  "رابط مفقود": "Missing link",
  "رابط غير صالح": "Invalid link",
  "رابط غير مسموح": "This link is not allowed",
  "الرابط غير صالح": "Invalid link",
  "الرابط طويل جداً": "The link is too long",
  "الرابط طويل جداً (الحد 2048 حرف)": "The link is too long (2048 characters max)",
  "يدعم http/https فقط": "Only http/https links are supported",
  "نطاق داخلي ممنوع": "Internal hosts are not allowed",
  "عنوان داخلي ممنوع": "Internal addresses are not allowed",
  "النطاق يشير إلى عنوان داخلي — ممنوع": "This domain points to an internal address — not allowed",
  "تعذّر التحقق من هذا النطاق — رُفض الرابط": "Could not verify this domain — the link was rejected",
  "الرابط ممنوع لأسباب أمنية": "This link is blocked for security reasons",

  // تحليل وتحميل
  "تعذّر تحليل الرابط — تأكد أنه عام وغير محمي": "Could not analyze the link — make sure it is public and not protected",
  "تعذّر قراءة القائمة": "Could not read the playlist",
  "لم يُعثر على فيديوهات في هذا الرابط": "No videos were found at this link",
  "صيغة غير مدعومة": "Unsupported format",
  "جودة غير مدعومة": "Unsupported quality",
  "فشل بدء التحميل": "Could not start the download",
  "فشل التحميل": "Download failed",
  "فشل الطلب": "Request failed",
  "الطابور ممتلئ — جرّب بعد قليل": "The queue is full — try again shortly",
  "كلمة سر الرابط غير صالحة": "Invalid link password",
  "كلمة سر الرابط لا تُحفظ على الخادم — أعد الجدولة": "Link passwords are never stored on the server — please schedule it again",
  "أوقات القص يجب أن تكون أرقاماً (بالثواني أو بصيغة mm:ss)": "Trim times must be numbers (seconds or mm:ss)",
  "بداية القص يجب أن تكون قبل نهايته": "The trim start must be before its end",
  "المهمة غير موجودة": "Task not found",
  "المهمة غير موجودة أو انتهت صلاحيتها": "The task does not exist or has expired",
  "هذه المهمة بدأت في تبويب آخر — أعد التحميل من هذه الصفحة": "This task was started in another tab — start the download again from this page",
  "لا يمكن إلغاء مهمة منتهية": "A finished task cannot be cancelled",
  "أُلغيت المهمة": "Task cancelled",
  "فشل إنهاء الملف": "Could not finalize the file",
  "توقّف التحميل قبل اكتماله": "The download stopped before it completed",
  "تجاوز التحميل المدة القصوى — جرّب جودة أقل أو مقطعاً أقصر": "The download exceeded the time limit — try a lower quality or a shorter clip",
  "توقّف مصدر الفيديو عن إرسال البيانات ولم تنجح المحاولات — جرّب لاحقاً أو رابطاً آخر": "The source stopped sending data and retries failed — try later or use another link",
  "أعاد الموقع ملفاً فارغاً — إعادة المحاولة بنسخة أخرى من الفيديو": "The site returned an empty file — retrying with another version of the video",
  "أعاد الموقع المصدر ملفاً فارغاً — جرّب جودة أو صيغة أخرى": "The source site returned an empty file — try another quality or format",
  "هذا الموقع يحتاج الخادم المساعد وهو غير متصل الآن — جرّب لاحقاً أو رابطاً من موقع آخر": "This site needs the helper server, which is offline right now — try later or use a link from another site",
  "الخادم مشغول الآن — أعد المحاولة بعد لحظات": "The server is busy right now — try again in a moment",
  "تأخر الموقع المصدر في الرد — أعد المحاولة بعد لحظات": "The source site took too long to respond — try again in a moment",
  "هذا المحتوى يتطلب تسجيل الدخول في الموقع المصدر — جرّب رابطاً عاماً": "This content requires signing in on the source site — try a public link",
  "هذا الموقع يرفض الاتصال من خوادم الاستضافة — جرّب رابطاً من موقع آخر": "This site refuses connections from hosting servers — try a link from another site",
  "لا يوجد فيديو في هذا الرابط": "There is no video at this link",
  "تعذّر تشغيل محرك التحميل": "Could not start the download engine",
  "تعذّر تشغيل محرك التحميل — تحقّق من الخيارات المدخلة": "Could not start the download engine — check the options you entered",
  "محرك التحميل غير مثبّت على الخادم": "The download engine is not installed on the server",
  "سيُستخرج الصوت بجودة 320kbps عبر FFmpeg": "The audio will be extracted at 320kbps with FFmpeg",
  "سيُحمّل مقطع قصير ثم يتحول إلى GIF": "A short clip will be downloaded and converted to a GIF",
  "سيُحمّل الفيديو بجودة المصدر المتاحة دون تعديل علامته المائية": "The video will be downloaded in the available source quality; its watermark is left as is",

  // أسباب فشل المصدر
  "يوتيوب طلب تحقق (Bot Check) — جرّب لاحقاً أو رابطاً من موقع آخر": "YouTube asked for verification (bot check) — try later or use a link from another site",
  "يوتيوب يحجب عنوان خادمنا حالياً (فحص «لست روبوت») — جرّب لاحقاً أو رابطاً من موقع آخر؛ بقية المواقع تعمل.": "YouTube is currently blocking our server (bot check) — try later or use a link from another site; other sites work.",
  "الموقع حدّ من طلبات الخادم مؤقتاً (429) — انتظر 10-30 دقيقة ثم أعد المحاولة": "The site is rate-limiting the server (429) — wait 10-30 minutes and try again",
  "الفيديو غير متاح أو خاص": "The video is unavailable or private",
  "الفيديو للأعضاء فقط — يحتاج اشتراك القناة": "Members-only video — it requires a channel membership",
  "الفيديو مقيّد بالعمر — يحتاج كلمة سر أو حساب": "Age-restricted video — it requires a password or an account",
  "الجودة/الصيغة المطلوبة غير متاحة لهذا الفيديو — جرّب جودة أقل": "The requested quality/format is not available for this video — try a lower quality",
  "الرابط غير مدعوم أو لا يحتوي فيديو قابل للتحميل": "The link is not supported or has no downloadable video",
  "FFmpeg غير مثبّت على السيرفر — ضروري للدمج وتحويل MP3/GIF": "FFmpeg is not installed on the server — it is required for merging and MP3/GIF conversion",
  "فشل فك تشفير يوتيوب (يلزم محرّك JS) — تأكد من ضبط YTDLP_JS_RUNTIME=node في .env": "Could not decode YouTube's player (a JS runtime is required on the server)",
  "تعذّر استخراج بيانات الفيديو من الموقع — جرّب لاحقاً": "Could not extract the video data from the site — try again later",
  "رفض الموقع الطلب (403) — قد يكون المحتوى محمياً أو مقيّداً؛ جرّب رابطاً آخر": "The site refused the request (403) — the content may be protected or restricted; try another link",
  "الصفحة غير موجودة (404) — تحقق من الرابط": "Page not found (404) — check the link",
  "تعذّر الوصول للموقع — تحقق من الإنترنت على السيرفر": "The site could not be reached from the server",
  "لا توجد مساحة كافية على قرص السيرفر": "The server is out of disk space",
  "يلزم JS runtime (Deno) لاستخراج يوتيوب بثبات": "A JS runtime is required on the server to extract YouTube reliably",

  // الجدولة
  "تعذّر حفظ الجدولة": "Could not save the schedule",
  "تعذّر بدء التحميل المجدول": "Could not start the scheduled download",
  "وقت غير صالح (ISO datetime)": "Invalid time (ISO datetime expected)",
  "اختر وقتاً في المستقبل": "Pick a time in the future",
  "الحد الأقصى 30 يوماً": "The maximum is 30 days ahead",
  "غير موجودة": "Not found",
  "انتهت صلاحية الجدولة قبل تشغيلها بعد إعادة التشغيل": "The schedule expired while the server was restarting",
  "تعذّرت استعادة الجدولة: رابط غير صالح": "The schedule could not be restored: invalid link",
  "تعذّرت استعادة الجدولة: كلمة سر الرابط لا تُحفظ على الخادم — أعد الجدولة": "The schedule could not be restored: link passwords are never stored — please schedule it again",

  // معالجة الفيديو
  "jobId مطلوب": "jobId is required",
  "jobId و target مطلوبان": "jobId and target are required",
  "صيغة الهدف غير مدعومة": "Unsupported target format",
  "معرّف الملف مفقود": "Missing file ID",
  "فشل التحويل": "Conversion failed",
  "فشل الضغط": "Compression failed",
  "فشل إنشاء GIF": "Could not create the GIF",
  "فشل إنشاء GIF — قد يكون الفيديو تالفاً أو codec غير مدعوم": "Could not create the GIF — the video may be corrupted or use an unsupported codec",
  "طابور معالجة الفيديو مزدحم — أعد المحاولة بعد قليل": "Video processing is busy — try again shortly",
  "FFmpeg غير مثبّت على الخادم — معالجة الفيديو غير متاحة": "FFmpeg is not installed on the server — video processing is unavailable",
  "انتهت مهلة معالجة الفيديو — جرّب ملفاً أقصر": "Video processing timed out — try a shorter file",
  "تعذّرت معالجة الملف — قد يكون تالفاً أو بصيغة غير مدعومة": "The file could not be processed — it may be corrupted or in an unsupported format",
  "فشلت معالجة الفيديو على الخادم": "Video processing failed on the server",
  "لم يُنتج المحرك ملفاً صالحاً": "The engine did not produce a valid file",
  "الناتج فارغ — قد يكون المصدر تالفاً": "The output is empty — the source may be corrupted",

  // ملفات ورفع وفحص
  "الملف غير موجود": "File not found",
  "الملف غير موجود أو انتهت صلاحيته": "The file does not exist or has expired",
  "الملف غير موجود — ارفعه أولاً": "File not found — upload it first",
  "الملف غير موجود — حمّل الفيديو أولاً": "File not found — download the video first",
  "الملف فارغ": "The file is empty",
  "تعذّر حفظ الملف": "Could not save the file",
  "هذا النوع لا يُقدَّم": "This file type is not served",
  "هذا الملف يخص جلسة أخرى": "This file belongs to another session",
  "هذا ليس ملف فيديو — GIF يحتاج فيديو": "This is not a video file — a GIF needs a video",
  "اسم ملف غير صالح": "Invalid file name",
  "مسار غير مسموح": "Path not allowed",
  "تعذّر الحفظ على سطح المكتب": "Could not save to the Desktop",
  "الحفظ على سطح المكتب متاح فقط عند تشغيل Vutlo على جهازك": "Saving to the Desktop is only available when Vutlo runs on your own computer",
  "لا توجد بيانات للفحص": "There is no data to scan",
  "عيّنة تالفة": "Corrupted sample",
  "عيّنة كبيرة جداً": "The sample is too large",
  "تعذّر الفحص — أعد المحاولة": "The scan failed — try again",
  "حجم الطلب يتجاوز الحد المسموح": "The request is larger than allowed",

  // حدود وتواصل وتقييم
  "طلبات كثيرة — تمهّل قليلاً": "Too many requests — slow down a little",
  "طلبات تحميل كثيرة — انتظر دقيقة": "Too many download requests — wait a minute",
  "رسائل كثيرة — جرّب لاحقاً": "Too many messages — try again later",
  "تم استلام بلاغات كثيرة — جرّب لاحقاً": "Too many reports received — try again later",
  "عمليات رفع كثيرة — جرّب بعد قليل": "Too many uploads — try again shortly",
  "تحويلات كثيرة — انتظر قليلاً": "Too many conversions — wait a little",
  "فحوصات كثيرة — جرّب بعد قليل": "Too many scans — try again shortly",
  "محاولات كثيرة — أعد المحاولة بعد دقائق": "Too many attempts — try again in a few minutes",
  "محاولات دخول كثيرة — انتظر 15 دقيقة ثم أعد المحاولة": "Too many login attempts — wait 15 minutes and try again",
  "محاولات دخول كثيرة من هذا الجهاز — انتظر 15 دقيقة": "Too many login attempts from this device — wait 15 minutes",
  "بيانات دخول الأدمن غير صحيحة": "Incorrect admin credentials",
  "Unauthorized — توكن غير صالح": "Unauthorized — invalid token",
  "بريد ورسالة صالحة مطلوبة": "A valid email and message are required",
  "معرّف التقييم غير صالح": "Invalid rating ID",
  "التقييم يجب أن يكون بين 1 و 5 نجوم": "The rating must be between 1 and 5 stars",
  "تعذّر حفظ التقييم": "Could not save the rating",
  "تعذّر قراءة التقييمات": "Could not read the ratings",
  "تعذّر سحب التقييم": "Could not withdraw the rating",
  "خطأ داخلي في السيرفر": "Internal server error",
  "طلب غير صالح": "Invalid request",
};

/** رسائل فيها قيمة متغيّرة: نمط ⇒ ترجمة */
const PATTERNS = [
  [/^الحد الأقصى (\d+) جدولة معلّقة$/, (m) => `At most ${m[1]} pending schedules`],
  [/^حجم الملف يتجاوز سقف الرفع (\d+)MB$/, (m) => `The file exceeds the ${m[1]}MB upload limit`],
  [/^صيغة غير مدعومة: (.+)$/, (m) => `Unsupported format: ${m[1]}`],
  [/^فشل التحميل — سبب غير معروف$/, () => "Download failed — unknown reason"],
  [/^فشل التحميل — (.+)$/s, (m) => `Download failed — ${m[1].replaceAll("[رابط]", "[link]").replaceAll("[مسار]", "[path]")}`],
  [/^انتهى yt-dlp بالكود (\S+)$/, (m) => `yt-dlp exited with code ${m[1]}`],
  [/^تعذّر تحويل الفيديو إلى GIF: (.+)$/s, (m) => `Could not convert the video to a GIF: ${translate(m[1].replace(/^خطأ FFmpeg$/, "FFmpeg error"))}`],
  [/^التحميل تجمّد \(الموقع توقف عن الإرسال\) — إعادة محاولة \((.+)\)$/, (m) => `The download stalled (the site stopped sending) — retrying (${m[1]})`],
  [/^(يوتيوب|الموقع) رفض المحاولة (\d+) — إعادة محاولة بعد (\d+) ثانية$/, (m) => `${m[1] === "يوتيوب" ? "YouTube" : "The site"} refused attempt ${m[2]} — retrying in ${m[3]}s`],
  [/^المسار غير موجود: (.+)$/, (m) => `Route not found: ${m[1]}`],
];

/** ترجمة نص واحد إلى الإنجليزية؛ غير المعروف يعود كما هو (لا نخفي سبباً). */
export function translate(text) {
  if (typeof text !== "string" || !text) return text;
  if (EN[text]) return EN[text];
  for (const [re, fn] of PATTERNS) {
    const m = re.exec(text);
    if (m) return fn(m);
  }
  return text;
}

const FIELDS = ["error", "notice", "message"];

/** يترجم حقول الرسائل في رد JSON (كائن أو قائمة كائنات) دون تعديل الأصل. */
export function translateBody(body) {
  if (Array.isArray(body)) return body.map(translateBody);
  if (!body || typeof body !== "object") return body;
  const out = { ...body };
  if (out.errors?.en) out.error = out.errors.en;
  for (const key of FIELDS) if (typeof out[key] === "string") out[key] = translate(out[key]);
  return out;
}
