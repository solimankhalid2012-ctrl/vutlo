// ─────────────────────────────────────────────
// schedulerService — جدولة التحميلات (Download Scheduler)
// مؤقّتات في الذاكرة + ثبات في قاعدة البيانات (حتى لا تضيع بعد
// إعادة تشغيل السيرفر). تُعاد تسليح المهام المعلّقة تلقائياً عند الإقلاع.
// ─────────────────────────────────────────────
import crypto from "crypto";
import { assertUrl, queueDownload } from "./ytdlpService.js";
import { askHome, homeOnline, prefersHome } from "./homeLink.js";
import { db } from "./db.js";

const schedules = new Map();
const idempotency = new Map();
const MAX_FUTURE = 1000 * 60 * 60 * 24 * 30; // حتى 30 يوماً
const MAX_TIMEOUT = 2 ** 31 - 1; // أقصى delay يقبله setTimeout (~24.8 يوماً)
const MAX_PENDING_PER_GUEST = 20;
const IDEM_TTL = 1000 * 60 * 10;
// مهمة ماتّ موعدها أثناء إيقاف السيرفر أكثر من 5 دقائق لا تُشغَّل بأثر رجعي.
const MAX_LATENESS = 1000 * 60 * 5;
// المنتهية تبقى يوماً في الذاكرة ليراها صاحبها، ثم تكفي نسخة القاعدة.
const FINISHED_TTL = 1000 * 60 * 60 * 24;

/** خطأ إدخال مكتوب بيدنا ⇒ آمن للعرض (expose) مع 400 */
const schedError = (message) => {
  const e = new Error(message);
  e.status = 400;
  e.expose = true;
  return e;
};

/** تحديث القاعدة مع تسجيل الفشل بدل ابتلاعه (BUG-12). */
function persist(id, patch) {
  return db.updateSchedule(id, patch).catch((err) => {
    console.error(`[scheduler] تعذّر حفظ تحديث الجدولة ${id}:`, err?.message || err);
    return false;
  });
}

/** كلمة سر الفيديو لا تُكتب على القرص: نحفظ علامة بدلها لنفشل بوضوح إن أُعيد التشغيل. */
function storableOptions({ password, ...rest } = {}) {
  return password ? { ...rest, needsPassword: true } : rest;
}

/** بلا تنظيف تنمو الخريطتان مع كل جدولة طوال عمر العملية. */
function prune(now = Date.now()) {
  for (const [id, r] of schedules) {
    if (r.status !== "pending" && r.status !== "running" && now - new Date(r.runAt).getTime() > FINISHED_TTL) schedules.delete(id);
  }
  for (const [key, v] of idempotency) if (v.expires <= now) idempotency.delete(key);
}

/** جدولة تحميل لوقت لاحق — تُنفّذ تلقائياً عبر queueDownload.
 *  SEC-01: التحقق من الرابط/SSRF هنا قبل إنشاء أي سجل، لا عند التنفيذ. */
export async function scheduleDownload({ url, runAt, options = {}, userId = null, idempotencyKey = null }) {
  if (!url || typeof url !== "string") throw schedError("رابط مفقود");
  if (url.length > 2048) throw schedError("الرابط طويل جداً");
  const safeUrl = await assertUrl(url); // يرفض not-a-url و127.0.0.1 فوراً
  const at = new Date(runAt).getTime();
  if (!Number.isFinite(at)) throw schedError("وقت غير صالح (ISO datetime)");
  const delay = at - Date.now();
  if (delay <= 0) throw schedError("اختر وقتاً في المستقبل");
  if (delay > MAX_FUTURE) throw schedError("الحد الأقصى 30 يوماً");

  prune();
  const pending = [...schedules.values()].filter((r) => r.userId === userId && r.status === "pending").length;
  if (pending >= MAX_PENDING_PER_GUEST) throw schedError(`الحد الأقصى ${MAX_PENDING_PER_GUEST} جدولة معلّقة`);

  const key = idempotencyKey ? String(idempotencyKey).slice(0, 128) : "";
  const idemId = key ? `${userId || ""}|${key}` : "";
  if (idemId) {
    const prior = idempotency.get(idemId);
    if (prior && prior.expires > Date.now()) {
      const existing = schedules.get(prior.id);
      if (existing) return publicRec(existing);
    }
    idempotency.delete(idemId);
  }

  const id = `sch_${Date.now().toString(36)}_${crypto.randomBytes(6).toString("hex")}`;
  const rec = {
    id, url: safeUrl, runAt: new Date(at).toISOString(), options, userId,
    ...(key ? { idempotencyKey: key } : {}),
    status: "pending", jobId: null, error: null, createdAt: Date.now(),
  };
  schedules.set(id, rec);
  if (idemId) idempotency.set(idemId, { id, expires: Date.now() + IDEM_TTL });
  arm(rec);
  const { idempotencyKey: _key, timer: _timer, ...row } = rec;
  db.addSchedule({ ...row, options: storableOptions(options) })
    .then((saved) => {
      // المهمة تعمل من الذاكرة لكنها لن تنجو من إعادة تشغيل ⇒ يجب أن يعرف المشغّل.
      if (saved === false) console.error(`[scheduler] الجدولة ${id} غير محفوظة في القاعدة`);
    })
    .catch((err) => console.error("[scheduler] تعذّر حفظ جدولة في القاعدة:", err?.message || err));
  return publicRec(rec);
}

/**
 * ضبط المؤقّت — يُعاد التسليح على دفعات لأن setTimeout يفيض
 * فوق ~24.8 يوماً فتُنفّذ المهمة فوراً إذا تجاوز الجدولة ذلك الحد.
 */
function arm(rec) {
  const remaining = new Date(rec.runAt).getTime() - Date.now();
  if (rec.status !== "pending") return;
  if (remaining <= 0) {
    // بعد إعادة التشغيل: لا ننفّذ جدولة انتهت صلاحيتها منذ زمن (BUG-11).
    if (-remaining > MAX_LATENESS) {
      const reason = "انتهت صلاحية الجدولة قبل تشغيلها بعد إعادة التشغيل";
      rec.status = "error";
      rec.error = reason;
      persist(rec.id, { status: "error", error: reason });
      return;
    }
    return void fire(rec);
  }
  rec.timer = setTimeout(() => (remaining > MAX_TIMEOUT ? arm(rec) : fire(rec)), Math.min(remaining, MAX_TIMEOUT));
  rec.timer.unref?.();
}

/** يبدأ التنزيل حيث يعمل: الخادم المنزلي للمواقع التي تحجب الاستضافة، وإلا هنا. */
function start(rec) {
  if (homeOnline() && prefersHome(rec.url)) return startAtHome(rec);
  // نمرّر معرّف تبويب الضيف حتى يستطيع صاحبه متابعة المهمة الناتجة فقط.
  return queueDownload(rec.url, { ...rec.options, userId: rec.userId || null });
}

async function startAtHome(rec) {
  const { status, body } = await askHome({
    method: "POST", path: "/api/download",
    headers: { "content-type": "application/json", ...(rec.userId ? { "x-guest-id": rec.userId } : {}) },
    body: JSON.stringify({ ...rec.options, url: rec.url }),
  });
  if (!body.jobId) throw Object.assign(schedError(body.error || "تعذّر بدء التحميل المجدول"), { status });
  return body;
}

async function fire(rec) {
  rec.status = "running";
  persist(rec.id, { status: "running" });
  try {
    const job = await start(rec);
    rec.jobId = job.jobId;
    rec.status = "done";
    persist(rec.id, { status: "done", jobId: job.jobId });
  } catch (e) {
    console.error(`[scheduler] ${rec.id}:`, e?.message || e);
    rec.status = "error";
    rec.error = e?.expose ? e.message : "تعذّر بدء التحميل المجدول";
    persist(rec.id, { status: "error", error: rec.error });
  }
}

/**
 * إلغاء مهمة مجدولة — async لأن سجلها قد يكون في القاعدة فقط.
 * كان يعيد !!rec فقط، فيردّ 404 على مهمة موجودة في القاعدة لكن غير موجودة
 * في الذاكرة (بعد إعادة تشغيل) رغم نجاح الإلغاء فعلياً.
 */
export async function cancelSchedule(id, userId = undefined) {
  const rec = schedules.get(id);
  //كان فحص الملكية يقفز تماماً إن لم تكن المهمة في الذاكرة، أي لكل مهمة
  // محفوظة من جلسة سابقة انتهت أو كانت منتهية أصلاً ⇒ أي زائر يمرّر معرّفاً
  // صادراً فيعلّم جدولة مستخدم آخر "ملغاة" (IDOR + كاشف وجود بالمعرّف).
  // نبحث في القاعدة عند غيابه عن الذاكرة ونطبّق قاعدة الملكية نفسها:
  // صاحب التبويب فقط، أو الأدمن (userId === undefined). لا استثناء للمهام بلا مالك.
  const known = rec ?? (await db.listSchedules().catch(() => [])).find((r) => r.id === id) ?? null;
  if (!known) return false; // غير موجودة إطلاقاً ⇒ لا نكتب شيئاً (fail-closed)
  if (userId !== undefined && known.userId !== userId) return false;
  if (rec) {
    if (rec.timer) clearTimeout(rec.timer);
    rec.timer = null;
    rec.status = "cancelled";
  }
  // نحدّث القاعدة أيضاً: مهمة محفوظة من جلسة سابقة ليست في الذاكرة،
  // والإلغاء ينجح فعلياً فلا يجوز أن يردّ السيرفر 404.
  const saved = await persist(id, { status: "cancelled" });
  return !!rec || !!saved;
}

export function listSchedules() {
  return [...schedules.values()].map(publicRec);
}

/** إيقاف المؤقّتات عند إغلاق الخادم (المهام محفوظة في القاعدة وتُستعاد بعده). */
export function stopSchedules() {
  for (const r of schedules.values()) if (r.timer) clearTimeout(r.timer);
}

/**
 * جدولات تبويب ضيف واحد — تستعملها /api/schedules.
 * userId هنا هو معرّف الضيف في sessionStorage (لا حساب)، والمهام بلا مالك
 * لا تُعرض لأحد سوى الأدمن عبر listSchedules().
 */
export function listSchedulesFor(guestOwnerId) {
  if (!guestOwnerId) return [];
  return [...schedules.values()]
    .map(publicRec)
    .filter((r) => r.userId === guestOwnerId);
}

/**
 *استعادة المهام المعلّقة بعد إعادة تشغيل السيرفر:
 * نقرأها من القاعدة ونعيد تسليح مؤقّتاتها. ما مضى موعده يُنفَّذ فوراً.
 */
export async function restoreSchedules() {
  const rows = await db.listSchedules().catch(() => []);
  const pending = rows.filter((r) => r.status === "pending");
  if (!pending.length) return 0;
  for (const r of pending) {
    const rec = { ...r, timer: null };
    try {
      // سجل قديم من قبل الإصلاح قد يحوي رابطاً داخلياً/غير صالح ⇒ لا يُنفَّذ.
      rec.url = await assertUrl(rec.url);
      if (rec.options?.needsPassword) throw schedError("كلمة سر الرابط لا تُحفظ على الخادم — أعد الجدولة");
      schedules.set(rec.id, rec);
      arm(rec);
    } catch (e) {
      rec.status = "error";
      rec.error = `تعذّرت استعادة الجدولة: ${e?.expose ? e.message : "رابط غير صالح"}`;
      schedules.set(rec.id, rec);
      persist(rec.id, { status: "error", error: rec.error });
    }
  }
  console.log(`[scheduler] أُعيد تسليح ${pending.length} مهمة مجدولة بعد الإقلاع`);
  return pending.length;
}

/** نسخة العرض: بلا مؤقّت ولا مفتاح idempotency ولا كلمة سر الرابط. */
function publicRec(r) {
  const { timer, idempotencyKey, options, ...pub } = r;
  const { password, ...safe } = options || {};
  return { ...pub, options: safe };
}