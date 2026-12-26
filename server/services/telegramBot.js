// ─────────────────────────────────────────────
// telegramBot — تكامل Telegram Bot (بدون مكتبات: fetch الأصلي)
// الإعداد: ضع TELEGRAM_BOT_TOKEN في .env ثم فعّل Webhook نحو:
//   POST https://your-api.com/api/bot/telegram
//
// الحماية (البوت واجهة عامة ⇒ لا يُترك مفتوحاً):
// • حدّ رسائل لكل محادثة (BOT_MAX_PER_MIN) يمنع تحويله إلى خدمة yt-dlp مجانية
// • قائمة مسموح اختيارية (TELEGRAM_ALLOWED_CHATS) — فارغة = مفتوح للجميع
// • كل خطأ يُطبع في السجل ويُعاد للمستخدم نص عام (لا تفاصيل داخلية)
// ─────────────────────────────────────────────
import { getVideoInfo, queueDownload, getJob, waitForJob } from "./ytdlpService.js";
import { publicUrl } from "../config/publicUrl.js";
import { safeJson } from "../config/safeJson.js";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const api = (m) => `https://api.telegram.org/bot${TOKEN}/${m}`;

/** معرّفات المحادثات المسموح لها (فارغة = لا قيود) */
const ALLOWED = new Set(
  (process.env.TELEGRAM_ALLOWED_CHATS || "").split(",").map((s) => s.trim()).filter(Boolean)
);
const MAX_PER_WINDOW = Math.max(1, Number(process.env.BOT_MAX_PER_MIN) || 3);
const WINDOW_MS = 60_000;
// بوت عام ⇒ معرّفات محادثات جديدة بلا توقف. بلا سقف تنمو الخريطتان للأبد.
const MAX_TRACKED_CHATS = 2000;
const MAX_CHAT_JOBS = 2000;

/** نافذة الطلبات لكل محادثة: Map<chatId, number[]> */
const hits = new Map();
/** مهمة started ⇒ أي محادثة تملكها (حتى لا يستعلم غريب عن تقدّمها) */
const chatJobs = new Map();

const chatAllowed = (id) => ALLOWED.size === 0 || ALLOWED.has(String(id));

function withinLimit(id) {
  const now = Date.now();
  const list = (hits.get(id) || []).filter((t) => now - t < WINDOW_MS);
  const over = list.length >= MAX_PER_WINDOW;
  if (over) hits.set(id, list);
  else { list.push(now); hits.set(id, list); }
  // حذف المفاتيح الخاملة عند تجاوز السقف فقط (لا مسح دوري مكلف لكل رسالة).
  if (hits.size > MAX_TRACKED_CHATS) {
    for (const [k, v] of hits) {
      if (k === id) continue;
      if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
      if (hits.size <= MAX_TRACKED_CHATS) break;
    }
  }
  return !over;
}

/** تذكّر ملكية المهمة مع سقف صارم: أقدم المفاتيح تخرج أولاً (Map مرتّب). */
function rememberJob(jobId, chatId) {
  chatJobs.set(jobId, chatId);
  while (chatJobs.size > MAX_CHAT_JOBS) {
    const oldest = chatJobs.keys().next().value;
    if (oldest === jobId) break;
    chatJobs.delete(oldest);
  }
}

async function tg(method, payload) {
  if (!TOKEN) throw new Error("ضع TELEGRAM_BOT_TOKEN في .env");
  const r = await fetch(api(method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return safeJson(r);
}

const say = (chatId, text) =>
  tg("sendMessage", { chat_id: chatId, text }).catch((e) => console.error("[telegram] send:", e?.message || e));

const describeDone = (j) => `انتهى التحميل: ${publicUrl(j.fileUrl)}\nالرابط مؤقت — نزّل الملف خلال 6 ساعات.`;

/** يرسل الرابط تلقائياً عند الانتهاء بدل مطالبة المستخدم بالاستعلام المتكرر. */
function notifyWhenDone(jobId, chatId) {
  waitForJob(jobId).then((j) => {
    if (j?.status === "done") return say(chatId, describeDone(j));
    if (j?.status === "error") return say(chatId, `فشل التحميل: ${j.error || "جرّب رابطاً آخر."}`);
    return null;
  });
}

/** معالجة رسالة واردة: /start أو /job <id> أو رابط فيديو */
export async function handleTelegramUpdate(update) {
  const msg = update?.message;
  if (!msg?.text) return { ok: true, ignored: true };
  const chatId = msg.chat.id;
  const text = msg.text.trim();

  if (text === "/start") {
    await say(
      chatId,
      "أهلاً بك في Vutlo Bot\n\nأرسل رابط فيديو من منصة معروفة (YouTube / TikTok / Instagram…) وسأجهّزه لك بالجودة التي يوفرها المصدر\n\nتابع المهمة بأمر: /job <رقم المهمة>"
    );
    return { ok: true };
  }

  //متابعة مهمة — للمالك فقط (المعرّفات عشوائية لكن الخطوة لا تُترك للعابثين)
  const jobCmd = text.match(/^\/job\s+(\S+)$/);
  if (jobCmd) {
    const jobId = jobCmd[1];
    if (chatJobs.get(jobId) !== chatId) {
      await say(chatId, "لا أملك هذه المهمة — أرسل الرابط من جديد.");
      return { ok: true, denied: true };
    }
    const j = getJob(jobId);
    if (!j) {
      await say(chatId, "انتهت صلاحية المهمة.");
      return { ok: true };
    }
    if (j.status === "done") await say(chatId, describeDone(j));
    else if (j.status === "error") await say(chatId, "فشل التحميل — جرّب رابطاً آخر.");
    else await say(chatId, `${Math.round(j.progress || 0)}% — ${j.stage || "downloading"}`);
    return { ok: true };
  }

  if (!chatAllowed(chatId)) {
    await say(chatId, "هذا البوت غير متاح لهذه المحادثة.");
    return { ok: true, blocked: true };
  }
  if (!withinLimit(chatId)) {
    await say(chatId, "طلبات كثيرة منك — انتظر دقيقة ثم أعد المحاولة.");
    return { ok: true, throttled: true };
  }

  const link = (text.match(/https?:\/\/\S+/) || [])[0];
  if (!link) {
    await say(chatId, "أرسل رابط فيديو صالحاً من فضلك.");
    return { ok: true };
  }

  await say(chatId, "نحلّل الرابط…");
  try {
    const info = await getVideoInfo(link);
    const job = await queueDownload(link, { quality: "1080p", format: "mp4" });
    rememberJob(job.jobId, chatId);
    await say(
      chatId,
      `${info.title}\nالمدة: ${info.duration}\n${info.uploader || "—"}\n\nبدأ التحميل — سأرسل الرابط هنا فور انتهائه.\nالتقدم الآن: /job ${job.jobId}`
    );
    notifyWhenDone(job.jobId, chatId);
    return { ok: true, jobId: job.jobId };
  } catch (e) {
    //ما كان خطأً (رابط خاص/محجوب) مفيد للمستخدم، وما كان خطأ داخلياً لا يُكشف
    console.error("[telegram]", e?.message || e);
    await say(chatId, e?.expose ? `${e.message}` : "تعذّر معالجة الرابط — جرّب رابطاً عاماً آخر.");
    return { ok: false };
  }
}
