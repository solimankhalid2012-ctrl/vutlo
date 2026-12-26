// ─────────────────────────────────────────────
// Admin API — دخول JWT منفصل + إحصائيات حية فقط
// لا حسابات مستخدمين ولا سجل تحميلات مركزي: الجمهور ضيوف.
// كل المسارات بعد /login محمية بـ requireAdmin
// ─────────────────────────────────────────────
import { Router } from "express";
import { signAdmin, requireAdmin, verifyAdminPassword } from "../middleware/adminAuth.js";
import { ADMIN_EMAIL } from "../config/security.js";
import { safeEqual } from "../config/passwords.js";
import { db } from "../services/db.js";
import { listJobs } from "../services/ytdlpService.js";
import { listSchedules } from "../services/schedulerService.js";

const r = Router();

// ── دخول الأدمن ──
// لا مقارنة نصية للكلمة، ولا رد يفاضل بين "بريد خاطئ" و"كلمة خاطئة".
// التوكن هنا وحده: لا يُصدر أي توكن للجمهور.
r.post("/login", (req, res) => {
  const { email = "", password = "" } = req.body || {};
  // ADMIN_EMAIL غير مضبوط ⇒ لا دخول (كان البريد الفارغ يطابق القيمة الفارغة)
  const emailOk = !!ADMIN_EMAIL && safeEqual(String(email).trim().toLowerCase(), ADMIN_EMAIL);
  const passOk = verifyAdminPassword(String(password));
  if (emailOk && passOk) return res.json({ token: signAdmin(ADMIN_EMAIL), email: ADMIN_EMAIL });
  res.status(401).json({ error: "بيانات دخول الأدمن غير صحيحة" });
});

r.use(requireAdmin);

// ── إحصائيات اللوحة — من الذاكرة فقط، بلا سجل مركزي للروابط ──
r.get("/stats", (req, res) => {
  const jobs = listJobs();
  const sch = listSchedules();
  const messages = Array.isArray(req.app?.locals?.messages) ? req.app.locals.messages : [];
  res.json({
    mode: db.mode(),
    totals: {
      jobs: jobs.length,
      schedules: sch.length,
      messages: messages.length,
    },
    jobs: {
      active: jobs.filter((j) => ["queued", "downloading"].includes(j.status)),
      done: jobs.filter((j) => j.status === "done").length,
      error: jobs.filter((j) => j.status === "error").length,
    },
    schedulesPending: sch.filter((s) => s.status === "pending").length,
    uptimeSec: Math.round(process.uptime()),
  });
});

r.get("/jobs", (req, res) => res.json(listJobs()));
r.get("/schedules", (req, res) => res.json(listSchedules()));
r.get("/messages", (req, res) => {
  const messages = Array.isArray(req.app?.locals?.messages) ? req.app.locals.messages : [];
  res.json(messages.slice(0, 200));
});

export default r;
