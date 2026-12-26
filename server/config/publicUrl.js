// ─────────────────────────────────────────────
// config/publicUrl.js — روابط مطلقة لما يُرسل خارج الموقع (بوتات)
// داخل الصفحة تكفي المسارات النسبية (/files/x)، أما في رسالة Telegram
// أو WhatsApp فالمسار النسبي نص لا يُفتح.
// ─────────────────────────────────────────────

/** أول عنوان صالح: PUBLIC_URL، ثم VITE_SITE_URL، ثم أول CLIENT_URL. */
export function publicBase(env = process.env) {
  const candidates = [env.PUBLIC_URL, env.VITE_SITE_URL, ...String(env.CLIENT_URL || "").split(",")];
  const hit = candidates.map((s) => String(s || "").trim()).find((s) => /^https?:\/\//i.test(s));
  return hit ? hit.replace(/\/+$/, "") : "";
}

export const publicUrl = (path, env = process.env) => `${publicBase(env)}${path || ""}`;
