// Admin API client — توكن الأدمن وحده، في sessionStorage (يمسح بإغلاق التبويب).
// الجمهور ضيوف بلا توكنات؛ هذا التوكن منفصل بسر ADMIN_JWT_SECRET.
import { langHeaders, pick } from "../utils/lang.js";

const BASE = import.meta.env.VITE_API_URL || "";
const KEY = "vv-admin-token";

// القراءة المباشرة كانت ترمي في Safari خاص/وضع التصفح الخاص
// ⇒ كل نداءات الأدمن تفشل بـ "تعذّر الاتصال" بدل 401.
const token = () => {
  try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; }
};
const clearToken = () => {
  try { sessionStorage.removeItem(KEY); } catch { /* لا شيء */ }
};

function friendly(status, serverMsg) {
  if (status === 401) return pick("بيانات دخول المدير غير صحيحة", "Incorrect admin credentials");
  if (status === 429) return pick("محاولات كثيرة جداً — انتظر قليلاً ثم أعد المحاولة", "Too many attempts — wait a little and try again");
  if (status === 403) return pick("لا تملك صلاحية لهذا الإجراء", "You are not allowed to do this");
  if (status >= 500) return pick("خطأ في الخادم — حاول لاحقاً", "Server error — try again later");
  return serverMsg || pick(`فشل الطلب (${status})`, `Request failed (${status})`);
}

/** تحليل JSON بأمان — استجابة فارغة تعيد {} بدل رمي SyntaxError */
async function safeJson(res) {
  const text = await res.text().catch(() => "");
  if (!text) return {};
  try { return JSON.parse(text); } catch { return {}; }
}

async function areq(path, options = {}) {
  const { headers, ...rest } = options;
  let res;
  try {
    res = await fetch(`${BASE}/api/admin${path}`, {
      ...rest,
      headers: { "Content-Type": "application/json", ...langHeaders(), ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...headers },
    });
  } catch {
    throw new Error(pick("تعذّر الاتصال بالخادم", "Could not reach the server"));
  }
  if (!res.ok) {
    const e = await safeJson(res);
    //توكن منتهٍ/ملغى ⇒ لا نتركه في التخزين، وإلا كل محاولة تعيد 401
    if (res.status === 401) clearToken();
    const err = new Error(friendly(res.status, e.error));
    err.status = res.status;
    throw err;
  }
  return safeJson(res);
}

/** توحيد أشكال الردود الآتية كمصفوفة أو { items } أو { data } */
const asArray = (v) => (Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : Array.isArray(v?.data) ? v.data : []);
const asObject = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

export const adminLogin = (email, password) =>
  areq("/login", { method: "POST", body: JSON.stringify({ email, password }) });
export const adminLogout = () => clearToken();
export const isAdmin = () => !!token();

// إحصائيات حية من ذاكرة الخادم فقط — لا سجل تحميلات مركزي.
export const adminStats = () => areq("/stats").then(asObject);
export const adminJobs = () => areq("/jobs").then(asArray);
export const adminSchedules = () => areq("/schedules").then(asArray);
export const adminMessages = () => areq("/messages").then(asArray);
