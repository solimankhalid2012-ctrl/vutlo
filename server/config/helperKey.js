// ─────────────────────────────────────────────
// config/helperKey.js — هوية الخادم المنزلي (Ed25519)
//
// المفتاح العام هنا ليس سراً: يتحقق به الموقع من توقيع جهاز المالك فقط.
// المفتاح الخاص في .vutlo-home.key على ذلك الجهاز وحده، خارج Git وVercel وDocker.
// جهاز آخر أو مفتاح جديد: npm run home يطبع المفتاح العام، وHELPER_PUBLIC_KEY
// في بيئة الخادم يستبدل القيمة أدناه.
// ─────────────────────────────────────────────
import crypto from "node:crypto";

const DEFAULT_PUBLIC_KEY = "MCowBQYDK2VwAyEAsXBCnDsLqVt29cq9AMmstdGmlSjwlgP1fVyCE7591Yo=";
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

const text = (method, path, time) => `vutlo-home\n${method.toUpperCase()}\n${path}\n${time}`;

export function signHelperRequest(privateKey, method, path, now = Date.now()) {
  return {
    "X-Helper-Time": String(now),
    "X-Helper-Signature": crypto.sign(null, Buffer.from(text(method, path, now)), privateKey).toString("base64url"),
  };
}

/** توقيع صحيح وحديث على هذا المسار بعينه؟ أي قيمة تالفة ⇒ رفض. */
export function helperRequestOk({ method, path, headers }, { publicKey = process.env.HELPER_PUBLIC_KEY || DEFAULT_PUBLIC_KEY, now = Date.now() } = {}) {
  const time = Number(headers["x-helper-time"]);
  const signature = String(headers["x-helper-signature"] || "");
  if (!publicKey || !signature || !Number.isFinite(time) || Math.abs(now - time) > MAX_CLOCK_SKEW_MS) return false;
  try {
    const key = crypto.createPublicKey({ key: Buffer.from(publicKey, "base64"), format: "der", type: "spki" });
    return crypto.verify(null, Buffer.from(text(method, path, time)), key, Buffer.from(signature, "base64url"));
  } catch {
    return false;
  }
}

export function createHelperKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return {
    privatePem: privateKey.export({ format: "pem", type: "pkcs8" }),
    publicKey: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
  };
}

export const publicKeyOf = (privatePem) =>
  crypto.createPublicKey(crypto.createPrivateKey(privatePem)).export({ format: "der", type: "spki" }).toString("base64");
