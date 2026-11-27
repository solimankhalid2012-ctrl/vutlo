// معرّف تبويب الضيف — ليس حساباً ولا يُخزَّن في localStorage.
// يعيش في sessionStorage: يُغلق مع التبويب، ويمنع زائراً من رؤية مهام تبويب آخر.
const KEY = "vv-guest";
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// إن تعذّر sessionStorage نستخدم معرّفاً ثابتاً لهذه الجلسة فقط؛ إعادة توليده
// مع كل طلب كانت تُفقد الضيف ملكية مهمته في وضع التصفح الخاص.
let memoryId = null;

const randomId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // متصفحات قديمة/سياقات غير آمنة: 16 بايت عشوائية بصيغة UUID متوافقة
  const b = new Uint8Array(16);
  globalThis.crypto?.getRandomValues?.(b);
  for (let i = 0; i < b.length; i += 1) if (!b[i]) b[i] = Math.floor(Math.random() * 256);
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`;
};

export function guestId() {
  try {
    let id = sessionStorage.getItem(KEY);
    if (!id || !UUID.test(id)) {
      id = randomId();
      sessionStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    if (!memoryId) memoryId = randomId();
    return memoryId;
  }
}

export const guestHeaders = () => ({ "X-Guest-Id": guestId() });
