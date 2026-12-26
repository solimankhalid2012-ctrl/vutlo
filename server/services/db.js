// ─────────────────────────────────────────────
// db.js — طبقة تخزين اختيارية (التقييمات والجدولات فقط)
//
// التنزيل لا يحتاج قاعدة بيانات، فلا يجوز أن يتوقف بسببها. بلا DATABASE_URL،
// أو إن تعذّر الاتصال، أو إن اختفت القاعدة أثناء التشغيل: نكمل من الذاكرة
// ونسجّل تحذيراً واضحاً. ما يضيع عندها عند إعادة التشغيل: التقييمات والجدولات.
//
// جدولا User وDownload باقيان في schema.prisma عمداً، لأن حذفهما من المخطط
// يجعل `prisma db push` يطلب إسقاط بيانات قائمة.
// ─────────────────────────────────────────────
let prisma = null;
let mode = "memory";

const mem = { schedules: [], ratings: [] };
const MAX_MEM_RATINGS = 5000;

/** خطأ إدخال آمن للعرض (بدل تسريب رسائل Prisma) */
const dbError = (message, status = 400) => {
  const e = new Error(message);
  e.status = status;
  e.expose = true;
  return e;
};

/** رسالة صالحة للسجل: بلا رابط قاعدة ولا رموز طويلة. */
const redact = (err) => String(err?.message || err)
  .replace(/(postgres(?:ql)?:\/\/)[^\s]+/gi, "$1[redacted]")
  .replace(/[A-Za-z0-9_-]{32,}/g, "[redacted]")
  .trim();
const logFailure = (what, err) => console.error(`[db] ${what}:`, redact(err));

/** القاعدة نفسها غير متاحة (اتصال، مصادقة، جداول غائبة) لا خطأ في صف واحد؟ */
const isUnavailable = (e) =>
  e?.name === "PrismaClientInitializationError" || /^(P1\d{3}|P2021|P2024)$/.test(String(e?.code || e?.errorCode || ""));

function useMemory(reason) {
  const client = prisma;
  prisma = null;
  mode = "memory";
  console.warn(`[db] ${reason} → وضع الذاكرة: التنزيل يعمل، والتقييمات والجدولات تضيع عند إعادة التشغيل`);
  client?.$disconnect().catch(() => { /* الاتصال ميت أصلاً */ });
}

/**
 * ينفّذ العملية على القاعدة، وإن كانت غير متاحة ينتقل إلى الذاكرة ويكمل الطلب
 * نفسه منها. أخطاء البيانات العادية (صف غير موجود…) تصل إلى المتصل كما هي.
 */
async function withStore(what, onDatabase, onMemory) {
  if (prisma) {
    try {
      return await onDatabase(prisma);
    } catch (e) {
      logFailure(what, e);
      if (!isUnavailable(e)) throw e;
      if (prisma) useMemory("القاعدة لم تعد متاحة");
    }
  }
  return onMemory();
}

/** خيارات الجدولة تُخزَّن كسلسلة JSON لأن SQLite لا يدعم نوع Json */
const parseOptions = (raw) => {
  if (raw && typeof raw === "object") return raw;
  try { return JSON.parse(raw || "{}"); } catch { return {}; }
};

const toSchedule = (r) => ({
  id: r.id, url: r.url, runAt: new Date(r.runAt).toISOString(),
  options: parseOptions(r.options), status: r.status,
  jobId: r.jobId || null, error: r.error || null,
  userId: r.userId || null,
  createdAt: new Date(r.createdAt).getTime(),
});

/**
 * إحصاء التقييم من توزيع { نجوم: عدد } — متوسط بمنزلة عشرية + التوزيع 1..5.
 * تُستخدم في المسارين (Prisma والذاكرة) فلا يختلف الرقم بين البيئتين.
 */
const statsOf = (pairs) => {
  const by = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  let count = 0;
  for (const [stars, n] of pairs) {
    if (!(stars in by)) continue;
    by[stars] += n;
    total += Number(stars) * n;
    count += n;
  }
  return { count, average: count ? Math.round((total / count) * 10) / 10 : 0, by };
};

/** التجميع في القاعدة لا في Node: كانت كل زيارة تقرأ جدول التقييمات كاملاً. */
const databaseStats = async (client) => {
  const rows = await client.rating.groupBy({ by: ["stars"], _count: { _all: true } });
  return statsOf(rows.map((r) => [r.stars, r._count._all]));
};
const memoryStats = () => statsOf(mem.ratings.map((r) => [r.stars, 1]));

const CONNECT_TIMEOUT_MS = 15_000;

/** لا ترمي أبداً: الخادم يُقلع بقاعدة أو بدونها. */
export async function initDb() {
  const url = String(process.env.DATABASE_URL || "").trim();
  if (!url) {
    useMemory("لا يوجد DATABASE_URL");
    return;
  }
  let timer;
  try {
    const { PrismaClient } = await import("@prisma/client");
    prisma = new PrismaClient();
    await Promise.race([
      prisma.$connect(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("connect timeout")), CONNECT_TIMEOUT_MS); }),
    ]);
    mode = url.startsWith("file:") ? "sqlite" : "postgres";
    console.log(`[db] Connected — ${mode.toUpperCase()} + Prisma`);
  } catch (err) {
    logFailure(`فشل الاتصال (${err?.name || "Error"})`, err);
    if (process.env.NODE_ENV !== "production") console.error("[db] للتطوير المحلي جرّب: npm run db:setup");
    useMemory("تعذّر الاتصال بالقاعدة");
  } finally {
    clearTimeout(timer);
  }
}

/** إغلاق الاتصال عند إيقاف الخادم */
export async function closeDb() {
  await prisma?.$disconnect().catch((e) => logFailure("disconnect", e));
}

export const db = {
  mode: () => mode,

  // ── المهام المجدولة ──
  async addSchedule(rec) {
    try {
      return await withStore("addSchedule", async (client) => {
        await client.scheduledTask.create({
          data: {
            id: rec.id, url: rec.url, runAt: new Date(rec.runAt),
            options: JSON.stringify(rec.options || {}), status: rec.status || "pending",
            userId: rec.userId || null,
          },
        });
        return true;
      }, () => {
        mem.schedules.push({ ...rec, createdAt: rec.createdAt || Date.now(), timer: undefined });
        return true;
      });
    } catch {
      return false;
    }
  },
  async updateSchedule(id, patch) {
    const data = {};
    for (const key of ["status", "jobId", "error"]) if (patch[key] !== undefined) data[key] = patch[key];
    if (!Object.keys(data).length) return true;
    try {
      return await withStore("updateSchedule", async (client) => {
        await client.scheduledTask.update({ where: { id }, data });
        return true;
      }, () => {
        const s = mem.schedules.find((x) => x.id === id);
        if (!s) return false;
        Object.assign(s, data);
        return true;
      });
    } catch {
      return false;
    }
  },
  /** كل الجدولات، أو جدولات مالك واحد عند تمرير userId (التصفية في القاعدة). */
  async listSchedules({ userId } = {}) {
    try {
      return await withStore("listSchedules", async (client) => {
        const rows = await client.scheduledTask.findMany({
          ...(userId !== undefined ? { where: { userId } } : {}),
          orderBy: { runAt: "asc" },
        });
        return rows.map(toSchedule);
      }, () => mem.schedules
        .filter((s) => userId === undefined || s.userId === userId)
        .map(({ timer, ...pub }) => pub));
    } catch {
      return [];
    }
  },

  // ── التقييمات ──
  /** إحصاء التقييمات: المتوسط + العدد + التوزيع 1..5 */
  async ratingStats() {
    try {
      return await withStore("ratingStats", databaseStats, memoryStats);
    } catch {
      throw dbError("تعذّر قراءة التقييمات", 500);
    }
  },
  /**
   * صوت واحد لكل معرّف متصفح: لو غيّر رأيه لاحقاً يُحدَّث سطره ولا يُضاف
   * سطر جديد — وإلا لصار العدّاد = عدد مرّات الضغط لا عدد المستخدمين.
   */
  async saveRating(clientId, stars) {
    const id = String(clientId || "").trim();
    // uuid من crypto.randomUUID() هو 36 خانة؛ نسمح حتى 64 لأنماط بديلة
    if (!/^[\w:-]{8,64}$/.test(id)) throw dbError("معرّف التقييم غير صالح");
    const n = Number(stars);
    if (!Number.isInteger(n) || n < 1 || n > 5) throw dbError("التقييم يجب أن يكون بين 1 و 5 نجوم");
    try {
      return await withStore("saveRating", async (client) => {
        await client.rating.upsert({
          where: { clientId: id },
          create: { clientId: id, stars: n },
          update: { stars: n },
        });
        return databaseStats(client);
      }, () => {
        const row = mem.ratings.find((r) => r.clientId === id);
        if (row) row.stars = n;
        else mem.ratings.unshift({ clientId: id, stars: n, createdAt: Date.now() });
        if (mem.ratings.length > MAX_MEM_RATINGS) mem.ratings.length = MAX_MEM_RATINGS;
        return memoryStats();
      });
    } catch {
      throw dbError("تعذّر حفظ التقييم", 500);
    }
  },
  /** حذف صوت معيّن — حق سحب التقييم. false إن لم يوجد. */
  async deleteRating(clientId) {
    const id = String(clientId || "");
    // deleteMany لا يرمي عند الغياب ⇒ الخطأ الحقيقي يصل للمتصل بدل ادّعاء النجاح
    return withStore("deleteRating",
      async (client) => (await client.rating.deleteMany({ where: { clientId: id } })).count > 0,
      () => {
        const before = mem.ratings.length;
        mem.ratings = mem.ratings.filter((r) => r.clientId !== id);
        return mem.ratings.length < before;
      });
  },

  /** حذف الصفوف المنتهية أجلها حسب جدول الاستبقاء الموثّق في LEGAL.md */
  async pruneExpired(now = Date.now()) {
    const cuts = {
      downloads: now - 180 * 86400_000,
      schedules: now - 30 * 86400_000,
      ratings: now - 365 * 86400_000,
    };
    try {
      return await withStore("pruneExpired", async (client) => {
        const [d, s, r] = await Promise.all([
          // صفوف قديمة من قبل إلغاء السجل المركزي — لا شيء يكتبها اليوم
          client.download.deleteMany({ where: { createdAt: { lt: new Date(cuts.downloads) } } }),
          client.scheduledTask.deleteMany({ where: { status: { not: "pending" }, createdAt: { lt: new Date(cuts.schedules) } } }),
          client.rating.deleteMany({ where: { createdAt: { lt: new Date(cuts.ratings) } } }),
        ]);
        return { downloads: d.count, schedules: s.count, ratings: r.count };
      }, () => {
        const s0 = mem.schedules.length;
        const r0 = mem.ratings.length;
        mem.schedules = mem.schedules.filter(
          (s) => (s.status || "pending") === "pending" || (s.createdAt || Date.now()) > cuts.schedules,
        );
        mem.ratings = mem.ratings.filter((r) => (r.createdAt || Date.now()) > cuts.ratings);
        return { downloads: 0, schedules: s0 - mem.schedules.length, ratings: r0 - mem.ratings.length };
      });
    } catch {
      return { downloads: 0, schedules: 0, ratings: 0 };
    }
  },
};
