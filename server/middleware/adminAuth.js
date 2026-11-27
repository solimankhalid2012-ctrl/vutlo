// ── JWT guard للوحة الإدارة فقط ──
// لا يوجد تسجيل مستخدمين في هذا التطبيق: الجميع ضيوف. الأدمن هو الهوية
// الوحيدة التي تُصدر توكن، وتفصل بينه وبين أي سر عام متغير ADMIN_JWT_SECRET.
// السر من config/security.js (مصدر واحد) — لا قيم افتراضية هنا إطلاقاً.
import jwt from "jsonwebtoken";
import { ADMIN_JWT_SECRET, JWT_ALG, ADMIN_PASS_HASH, ADMIN_PASS_PLAIN, PROD } from "../config/security.js";
import { verifyPassword, safeEqual } from "../config/passwords.js";

const BASE = { algorithm: JWT_ALG, audience: "vutlo-admin" };

export function signAdmin(email) {
  return jwt.sign({ email, role: "admin" }, ADMIN_JWT_SECRET, { ...BASE, expiresIn: "12h" });
}

function readBearer(req) {
  const h = req.headers.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

/** الأدمن إن كان التوكن صالحاً، وإلا null — لا يرمي خطأً على الزائر. */
export function optionalAdmin(req) {
  const token = readBearer(req);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, ADMIN_JWT_SECRET, { algorithms: [JWT_ALG], audience: "vutlo-admin" });
    return payload.role === "admin" ? payload : null;
  } catch {
    return null;
  }
}

export function requireAdmin(req, res, next) {
  const payload = optionalAdmin(req);
  if (!payload) return res.status(401).json({ error: "Unauthorized — توكن غير صالح" });
  req.admin = payload;
  next();
}

/**
 * التحقق من كلمة سر الأدمن.
 * - المفضّل: ADMIN_PASS_HASH (scrypt) — لا تُخزَّن الكلمة الصريحة إطلاقاً.
 * - للتطوير فقط: ADMIN_PASS_PLAIN للمقارنة.
 * - في الإنتاج بلا hash ⇒ يرفض (مفروض أن يكون resolveSecret قد أوقف الإقلاع أصلاً).
 */
export function verifyAdminPassword(password = "") {
  if (ADMIN_PASS_HASH) return verifyPassword(password, ADMIN_PASS_HASH).ok;
  if (PROD || !ADMIN_PASS_PLAIN) return false;
  return safeEqual(String(password), String(ADMIN_PASS_PLAIN));
}
