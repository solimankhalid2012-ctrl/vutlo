// ── طبقة الاتصال بالباكند ──
import { getAdvOptions } from "../hooks/useAdvOptions.js";
import { guestHeaders } from "../utils/guest.js";
import { langHeaders, pick } from "../utils/lang.js";

const BASE = import.meta.env.VITE_API_URL || "";

/**
 * تحليل JSON بأمان: استجابة فارغة أو غير JSON تعيد {} بدل رمي
 * "Unexpected end of JSON input" (وهي تظهر كـ Uncaught (in promise)).
 */
async function safeJson(res) {
  const text = await res.text().catch(() => "");
  if (!text) return {};
  try { return JSON.parse(text); } catch { return {}; }
}

const GATEWAY = new Set([502, 503, 504]);
const WAKE_RETRIES = 6;
const WAKE_WAIT_MS = 5000;

async function req(path, options = {}) {
  const { headers, ...rest } = options;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...rest,
      // ندمج headers بعد options حتى لا يُسقط options.headers ترويسة الضيف.
      headers: { "Content-Type": "application/json", ...guestHeaders(), ...langHeaders(), ...headers },
    });
  } catch {
    const e = new Error(pick("تعذّر الاتصال بالخادم — تحقق من اتصالك وحاول مجدداً", "Could not reach the server — check your connection and try again"));
    e.status = 0;
    throw e;
  }
  if (!res.ok) {
    const err = await safeJson(res);
    // رد بلا JSON بهذه الأكواد من الوسيط لا من خادمنا: نائم أو يُعاد نشره
    const gateway = !err.error && GATEWAY.has(res.status);
    const e = new Error(err.error || (gateway
      ? pick("الخادم لا يستجيب الآن — أعد المحاولة بعد دقيقة", "The server is not responding — try again in a minute")
      : pick(`فشل الطلب (${res.status})`, `Request failed (${res.status})`)));
    e.status = res.status;
    e.gateway = gateway;
    throw e;
  }
  return safeJson(res);
}

/** ينتظر استيقاظ الخادم (نحو 30 ثانية) بدل إعلان فشل لم يحدث على خادمنا أصلاً. */
async function reqAwake(path, options) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await req(path, options);
    } catch (e) {
      if (!e.gateway || attempt >= WAKE_RETRIES) throw e;
      await new Promise((resolve) => setTimeout(resolve, WAKE_WAIT_MS));
    }
  }
}

/** حماية من ردود غير متوقعة: القوائم يجب أن تبقى مصفوفات حتى لا تنهار الصفحة */
const asArray = (v) => (Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : []);
const asObject = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

/** POST /api/info — معاينة الفيديو (عنوان + thumbnail + مدة + جودات) */
export const fetchVideoInfo = (url) => reqAwake("/api/info", { method: "POST", body: JSON.stringify({ url }) }).then(asObject);

/** POST /api/download — بدء التحميل (يُرجع fileUrl / jobId)
 * مصدر واحد للحقيقة: المتجر المشترك (vv-adv) ثم حقول extra الصريحة من النموذج.
 * الحقول undefined تُستبعد حتى لا تمسح قيمة محفوظة. */
export const startDownload = (url, { quality, format, extra, gif } = {}) => {
  const { password, ...stored } = getAdvOptions();
  const explicit = Object.fromEntries(
    Object.entries(extra || {}).filter(([, v]) => v !== undefined),
  );
  return reqAwake("/api/download", {
    method: "POST",
    //gif: خيارات صورة GIF — تُرسل فقط مع format=gif (الخادم يقرؤها عندها)
    body: JSON.stringify({
      url, quality, format, ...stored,
      // كلمة السر تُرسل فقط عند الحاجة، ولا تُخزَّن في المتصفح.
      ...(password ? { password } : {}),
      ...explicit,
      ...(format === "gif" && gif ? { gif } : {}),
    }),
  });
};

/**نموذج التواصل */
export const postContact = (data) => req("/api/contact", { method: "POST", body: JSON.stringify(data) });

/**POST /api/playlist — عناصر قائمة تشغيل/قناة */
export const fetchPlaylist = (url) =>
  reqAwake("/api/playlist", { method: "POST", body: JSON.stringify({ url }) }).then((d) => ({
    ...asObject(d),
    entries: asArray(d?.entries),
  }));

/**GET /api/job/:id — حالة مهمة + تقدم حي */
export const getJob = (id) => req(`/api/job/${id}`).then(asObject);

/**DELETE /api/job/:id — إلغاء مهمة جارية */
export const cancelJob = (id) => req(`/api/job/${id}`, { method: "DELETE" });

/**الجدولة */
export const scheduleDownload = (payload) =>
  reqAwake("/api/schedule", {
    method: "POST",
    // إعادة المحاولة لا تُنشئ جدولة ثانية: الخادم يعيد السجل نفسه لنفس المفتاح
    headers: { "Idempotency-Key": `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}` },
    body: JSON.stringify(payload),
  });
export const getSchedules = () => req("/api/schedules").then(asArray);
export const cancelSchedule = (id) => req(`/api/schedule/${id}`, { method: "DELETE" });

/**FFmpeg: تحويل / ضغط / GIF */
export const convertJob = (jobId, target) => req("/api/convert", { method: "POST", body: JSON.stringify({ jobId, target }) });
export const compressJob = (jobId, crf = 28) => req("/api/compress", { method: "POST", body: JSON.stringify({ jobId, crf }) });
export const gifJob = (jobId, opts = {}) => req("/api/gif", { method: "POST", body: JSON.stringify({ jobId, ...opts }) });

/**POST /api/save-desktop — ينسخ ملفاً مكتملاً إلى سطح مكتب هذا الجهاز */
export const saveToDesktop = (file) => req("/api/save-desktop", { method: "POST", body: JSON.stringify({ file }) }).then(asObject);

/**توثيق API العام */
export const getApiDocs = () => req("/api/docs").then(asObject);

/**
 * روابط الملفات القادمة من الباكند (/files/xxx.mp4) نسبية.
 * في التطوير (نفس الأصل) هي صحيحة، لكن عند فصل الواجهة عن الباكند
 * (VITE_API_URL يشير إلى api.example.com) تفشل روابط التنزيل.
 * نحوّلها المطلقة هنا مرة واحدة بدل تكرار المنطق في كل مكوّن.
 */
export const fileUrl = (p) => {
  const path = String(p || "");
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith("data:")) return path;
  if (!path.startsWith("/")) return path;
  return `${BASE}${path}`;
};
