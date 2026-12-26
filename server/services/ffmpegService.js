// ─────────────────────────────────────────────
// ffmpegService — تحويل الصيغ / ضغط / GIF عبر FFmpeg مباشرة
// يتطلب: ffmpeg في PATH (أو FFMPEG_PATH في .env)
//
// الأمان/الاستقرار:
// • حدّ تزامن (MAX_FFMPEG) + طابور محدود ⇒ لا يمكن استنزاف المعالج بطلبات متوازية
// • -nostdin ⇒ ffmpeg لا يلتقط stdin أبداً (يمنع تعليق العمليات)
// • تقييد كل معامل من المستخدم (start/duration/width/crf) قبل بناء الأمر
// • لا تُعاد مسارات داخلية للعميل (basename فقط) ولا رسائل ffmpeg الخام
// ─────────────────────────────────────────────
import { execFile } from "child_process";
import { promisify } from "util";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { DOWNLOAD_DIR } from "./paths.js";
import { findJobMedia } from "./jobFiles.js";

const exec = promisify(execFile);
/** مسار ffmpeg الفعّال — يُصدَّر ليستخدمه yt-dlp عبر --ffmpeg-location */
export const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";

const CONVERTIBLE = new Set(["mp4", "mkv", "webm", "avi", "mp3"]);

/** حدّ العمليات المتزامنة وطابور الانتظار (حماية من DoS) */
export const MAX_FFMPEG = Math.max(1, Number(process.env.MAX_FFMPEG) || 2);
const MAX_WAITING = Math.max(0, Number(process.env.FFMPEG_MAX_WAITING) || 6);

let active = 0;
const waiting = [];

/** خطأ آمن للعرض على المستخدم (expose) أو خطأ داخلي */
const userError = (message, status = 400) => {
  const e = new Error(message);
  e.status = status;
  e.expose = true;
  return e;
};

function acquire() {
  if (active < MAX_FFMPEG) {
    active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (waiting.length >= MAX_WAITING) {
      reject(userError("طابور معالجة الفيديو مزدحم — أعد المحاولة بعد قليل", 503));
      return;
    }
    waiting.push(() => {
      active += 1;
      resolve();
    });
  });
}

function release() {
  active -= 1;
  const next = waiting.shift();
  if (next) next();
}

/** عدد العمليات الجارية + المنتظرة (لـ /api/health) */
export function ffmpegDepth() {
  return { active, waiting: waiting.length, max: MAX_FFMPEG };
}

/** يشغّل ffmpeg مع Flags أمان موحّدة (stdin/loglevel/buffer/timeout) */
async function run(args, timeoutMs, what) {
  try {
    return await exec(
      FFMPEG,
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args],
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true }
    );
  } catch (e) {
    // stderr الخاص بـffmpeg قد يحتوي مسارات داخلية — نطبعه في السجل فقط
    console.error(`[ffmpeg:${what}]`, String(e?.stderr || e?.message || e).slice(0, 800));
    const m = String(e?.message || "");
    if (e?.code === "ENOENT")
      throw userError("FFmpeg غير مثبّت على الخادم — معالجة الفيديو غير متاحة", 503);
    // execFile يعلّم المهلة بـkilled لا بنص الرسالة («Command failed: …»)
    if (e?.killed || e?.code === "ETIMEDOUT")
      throw userError("انتهت مهلة معالجة الفيديو — جرّب ملفاً أقصر", 504);
    if (/No such file|Invalid data|does not contain any stream|Unknown encoder|Invalid argument|not a directory/i.test(m))
      throw userError("تعذّرت معالجة الملف — قد يكون تالفاً أو بصيغة غير مدعومة");
    throw userError("فشلت معالجة الفيديو على الخادم", 500);
  }
}

async function withSlot(fn) {
  await acquire();
  try {
    return await fn();
  } finally {
    release();
  }
}

function resolveInput(jobIdOrPath) {
  // يقبل jobId أو مسار ملف داخل مجلد التحميل فقط (حماية من Path Traversal)
  const base = path.basename(String(jobIdOrPath || ""));
  if (!base) throw userError("معرّف الملف مفقود");
  const direct = path.join(DOWNLOAD_DIR, base);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const media = findJobMedia(base);
  if (media) return media;
  throw userError("الملف غير موجود — حمّل الفيديو أولاً", 404);
}

const discard = (file) => { try { fs.unlinkSync(file); } catch { /* لم يُنشأ */ } };

/** يتأكد أن ffmpeg أنتج ملفاً فعلياً (وإلا فلا نُبلّغ العميل بنجاح كاذب) */
function assertOutput(out) {
  let size = 0;
  try {
    size = fs.statSync(out).size;
  } catch {
    throw userError("لم يُنتج المحرك ملفاً صالحاً", 500);
  }
  if (!size) {
    try { fs.unlinkSync(out); } catch { /* تجاهُل */ }
    throw userError("الناتج فارغ — قد يكون المصدر تالفاً", 500);
  }
  return size;
}

/**تحويل الصيغة: MP4 ↔ MKV ↔ WEBM ↔ AVI + استخراج MP3 */
export async function convertTo(jobIdOrPath, target) {
  if (!CONVERTIBLE.has(target)) throw userError("صيغة الهدف غير مدعومة");
  return withSlot(async () => {
    const input = resolveInput(jobIdOrPath);
    const out = input.replace(/\.[^.]+$/, "") + `_converted.${target}`;
    const args =
      target === "mp3"
        ? ["-i", input, "-vn", "-b:a", "320k", out]
        : ["-i", input, "-c", "copy", out]; // نسخ سريع بدون إعادة ترميز
    try {
      await run(args, 1000 * 60 * 30, "convert").catch((e) => {
        // انتهاء المهلة أو غياب المحرك لا يُصلحهما ترميز ثانٍ أبطأ
        if (e.status === 504 || e.status === 503) throw e;
        // النسخ فشل (صيغ غير متوافقة) ⇒ إعادة ترميز كاملة
        return run(["-i", input, out], 1000 * 60 * 30, "convert-fallback");
      });
    } catch (e) {
      discard(out); // ناتج مبتور لا يبقى رابطاً صالحاً في /files
      throw e;
    }
    const size = assertOutput(out);
    return { file: path.basename(out), fileUrl: `/files/${path.basename(out)}`, size };
  });
}

/**ضغط الفيديو (CRF أعلى = حجم أصغر؛ الافتراضي 28 متوازن) */
export async function compressVideo(jobIdOrPath, crf = 28) {
  const c = Math.min(Math.max(Number(crf) || 28, 18), 40);
  return withSlot(async () => {
    const input = resolveInput(jobIdOrPath);
    const out = input.replace(/\.[^.]+$/, "") + `_compressed.mp4`;
    await run(
      ["-i", input, "-vcodec", "libx264", "-crf", String(c), "-preset", "veryfast", "-acodec", "aac", out],
      1000 * 60 * 60,
      "compress"
    ).catch((e) => { discard(out); throw e; });
    const size = assertOutput(out);
    const before = fs.statSync(input).size;
    return {
      file: path.basename(out),
      fileUrl: `/files/${path.basename(out)}`,
      before,
      after: size,
      // النتيجة قد تكون أكبر (CRF 18 على مقطع مرتفع) ⇒ لا نعرض "توفير" سالباً
      savedPct: before > 0 ? Math.max(0, Math.round((1 - size / before) * 100)) : 0,
    };
  });
}

/** أنماط الـdithering المدعومة في paletteuse (أسماء مقبولة فقط).
 * كانت القائمة هنا bayer2 و fs — وهما **غير صالحين** في ffmpeg الحديث
 *  (اختُبرا على ffmpeg 9 ⇒ "Undefined constant") فكان اختيارهما من الواجهة
 *  يُفشل عملية التحويل كاملة. القائمة أدناه من `ffmpeg -h filter=paletteuse`. */
export const GIF_DITHERERS = ["none", "bayer", "heckbert", "floyd_steinberg", "sierra2", "sierra2_4a", "sierra3", "burkes", "atkinson"];
/** أسماء قديمة من الواجهة ⇒ أقرب اسم صالح (حتى لا ينكسر خيار محفوظ) */
export const DITHER_ALIASES = { bayer2: "bayer", fs: "floyd_steinberg" };

/** القيم الافتراضية لـGIF — مصدر واحد للـAPI والواجهة وتسمية الملفات */
export const GIF_DEFAULTS = {
  start: 0, duration: 4, width: 480,
  fps: 12, dither: "bayer", bayerScale: 2, loop: 0, speed: 1,
};

/** تقييد معاملات GIF في مكان واحد (قابل للاختبار).
 *  كل قيمة من المستخدم تمرّ هنا قبل بناء أمر ffmpeg — لا رقم يُدخَل مباشرة. */
export function clampGifArgs({
  start = GIF_DEFAULTS.start,
  duration = GIF_DEFAULTS.duration,
  width = GIF_DEFAULTS.width,
  fps = GIF_DEFAULTS.fps,
  dither = GIF_DEFAULTS.dither,
  bayerScale = GIF_DEFAULTS.bayerScale,
  loop = GIF_DEFAULTS.loop,
  speed = GIF_DEFAULTS.speed,
} = {}) {
  const num = (v, def) => (Number.isFinite(Number(v)) ? Number(v) : def);
  const d = String(dither ?? "").trim().toLowerCase();
  const dithered = GIF_DITHERERS.includes(d) ? d : DITHER_ALIASES[d] || GIF_DEFAULTS.dither;
  return {
    start: Math.min(Math.max(Math.round(num(start, 0)), 0), 6 * 3600),
    duration: Math.min(Math.max(Math.round(num(duration, GIF_DEFAULTS.duration)), 1), 30),
    width: Math.min(Math.max(Math.round(num(width, GIF_DEFAULTS.width)), 120), 720),
    fps: Math.min(Math.max(Math.round(num(fps, GIF_DEFAULTS.fps)), 5), 30),
    dither: dithered,
    // خلط Bayer المدقّق (bayer_scale) — الخيار الوحيد الرقمي الذي يقبله paletteuse
    bayerScale: Math.min(Math.max(Math.round(num(bayerScale, GIF_DEFAULTS.bayerScale)), 0), 5),
    loop: Math.min(Math.max(Math.round(num(loop, 0)), 0), 10), // 0 = تكرار بلا نهاية
    speed: Math.min(Math.max(Number(num(speed, 1).toFixed(2)), 0.25), 4),
  };
}

/** سلسلة فلتر GIF (مصدَّرة للاختبار): الأهم أن السرعة والـfps والعرض مُقيَّدة */
export function buildGifFilter(o = {}) {
  const { fps, width, speed } = clampGifArgs(o);
  // setpts يعيد حساب الزمن ⇒ سرعة 2x تجعل المقطع أقصر مرتين (بلا إطارات مفقودة)
  const speedPart = speed === 1 ? "" : `,setpts=${(1 / speed).toFixed(4)}*PTS`;
  return `fps=${fps},scale=${width}:-1:flags=lanczos${speedPart}`;
}

/** اسم ملف يميّز كل تركيبة خيارات — بما فيها وقت البدء والمدة،
 *  وإلا تولّد مقطعان مقصوصان مختلفان نفس الاسم وتُستبدل ملفاتهما. */
export function gifOutputName(base, o) {
  const tag = [
    o.start ? `s${o.start}` : "",
    o.duration !== GIF_DEFAULTS.duration ? `d${o.duration}` : "",
    o.width,
    o.fps,
    o.speed === 1 ? "" : `${o.speed}x`,
    o.loop === 0 ? "" : `x${o.loop}`,
    o.dither === GIF_DEFAULTS.dither ? "" : o.dither,
    o.dither === "bayer" && o.bayerScale !== GIF_DEFAULTS.bayerScale ? `b${o.bayerScale}` : "",
  ]
    .filter(Boolean)
    .join("_");
  return `${base}_${tag}.gif`;
}

/**لوحتا ألوان مرحلتان (palettegen ثم paletteuse) — جوهر جودة GIF.
 *  مفصولة عن مسار الملف عمداً ليستخدمها رفعُ الملف المحلي: ما المهم هو
 *  «مسار دخل + مسار خرج + خيارات» لا أن يكون المصدر مهمة تحميل. */
/** ترويسة paletteuse: اسم من القائمة الصالحة + bayer_scale عند اللزوم */
export function buildPaletteUse(o = {}) {
  const { dither, bayerScale } = clampGifArgs(o);
  const scale = dither === "bayer" ? `:bayer_scale=${bayerScale}` : "";
  return `paletteuse=dither=${dither}${scale}:diff_mode=rectangle`;
}

async function renderGif(input, out, options) {
  const { start, duration, loop } = options;
  const palette = path.join(path.dirname(out), `.gifpalette_${crypto.randomUUID()}.png`);
  const vf = buildGifFilter(options);
  const use = buildPaletteUse(options);
  try {
    await run(["-ss", String(start), "-t", String(duration), "-i", input, "-vf", `${vf},palettegen=stats_mode=diff`, palette], 1000 * 60 * 10, "gif-palette");
    await run(
      ["-ss", String(start), "-t", String(duration), "-i", input, "-i", palette, "-lavfi", `${vf} [x]; [x][1:v] ${use}`, "-loop", String(loop), out],
      1000 * 60 * 10,
      "gif"
    );
  } finally {
    try { fs.unlinkSync(palette); } catch { /* تجاهُل */ }
  }
  return assertOutput(out);
}

/**تحويل مقطع إلى GIF متحرك (لوحة ألوان مزدوجة لجودة عالية) */
export async function videoToGif(jobIdOrPath, opts = {}) {
  const options = clampGifArgs(opts);
  return withSlot(async () => {
    const input = resolveInput(jobIdOrPath);
    const base = input.replace(/\.[^.]+$/, "");
    const out = gifOutputName(base, options);
    const size = await renderGif(input, out, options);
    return { file: path.basename(out), fileUrl: `/files/${path.basename(out)}`, size, ...options };
  });
}

/**GIF من أي مسار فيديو على القرص (للملف المرفوع محلياً).
 *  لا يمرّ عبر resolveInput لأن الملف ليس مهمة تحميل واسمه مُعرّف غير مسمّى. */
export async function gifFromPath(inputPath, outPath, opts = {}) {
  const options = clampGifArgs(opts);
  return withSlot(async () => {
    const size = await renderGif(inputPath, outPath, options);
    return { size, ...options };
  });
}

