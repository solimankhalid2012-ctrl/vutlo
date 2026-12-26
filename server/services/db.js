// ─────────────────────────────────────────────
// db.js — طبقة قاعدة البيانات
// Prisma + SQLite افتراضياً (ملف دائم prisma/dev.db)،
// ويقبل PostgreSQL عبر DATABASE_URL، مع وضع ذاكرة للتطوير فقط.
// (نفس الواجهة في الحالات الثلاث — الكود الأعلى لا يتغير)
//
// الجمهور ضيوف: لا دوال مستخدمين ولا نقاط ولا سجل تحميلات هنا. جدولا User
// وDownload باقيان في schema.prisma عمداً، لأن حذفهما من المخطط يجعل
// `prisma db push` يطلب إسقاط بيانات عند إقلاع الإنتاج.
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

const logFailure = (what, err) => console.error(`[db] ${what}:`, err?.message || err);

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
const readRatingStats = async () => {
  if (!prisma) return statsOf(mem.ratings.map((r) => [r.stars, 1]));
  const rows = await prisma.rating.groupBy({ by: ["stars"], _count: { _all: true } });
  return statsOf(rows.map((r) => [r.stars, r._count._all]));
};

export async function initDb() {
  const url = process.env.DATABASE_URL;
  const isProd = process.env.NODE_ENV === "production";
  if (!url) {
    // ARCH-01/SEC-03: السقوط إلى الذاكرة في الإنتاج يعني فقدان كل الجدولات
    // والتقييمات عند أول إعادة تشغيل دون أن يعرف المشغّل. نفشل مغلقاً.
    if (isProd) throw new Error("[db] DATABASE_URL مطلوب في الإنتاج — لا يعمل وضع الذاكرة هنا");
    console.log("[db] لا يوجد DATABASE_URL → وضع الذاكرة (البيانات مؤقتة!)");
    return;
  }
  try {
    const { PrismaClient } = await import("@prisma/client");
    prisma = new PrismaClient();
    await prisma.$connect();
    mode = url.startsWith("file:") ? "sqlite" : "postgres";
    console.log(`[db] Connected — ${mode.toUpperCase()} + Prisma`);
  } catch (err) {
    // لا نطبع e.message: قد تحوي بيانات اعتماد DATABASE_URL.
    // نُخفي أي رابط postgres وأي رمز طويل قبل تسجيل نسخة مُطهّرة للتشخيص.
    const safe = String(err?.message || err)
      .replace(/(postgres(?:ql)?:\/\/)[^\s]+/gi, "$1[redacted]")
      .replace(/[A-Za-z0-9_-]{32,}/g, "[redacted]");
    console.error(`[db] فشل اتصال Prisma (${err?.name || "Error"}): ${safe}`);
    if (isProd) throw new Error("[db] فشل الاتصال بقاعدة البيانات في الإنتاج — راجع DATABASE_URL دون طباعته");
    prisma = null;
    mode = "memory";
    console.error("[db] فشل الاتصال بـPrisma → وضع الذاكرة: البيانات ستضيع عند إعادة التشغيل. جرّب: npm run db:setup");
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
    if (prisma) {
      try {
        await prisma.scheduledTask.create({
          data: {
            id: rec.id, url: rec.url, runAt: new Date(rec.runAt),
            options: JSON.stringify(rec.options || {}), status: rec.status || "pending",
            userId: rec.userId || null,
          },
        });
        return true;
      } catch (e) {
        logFailure("addSchedule", e);
        return false;
      }
    }
    mem.schedules.push({ ...rec, createdAt: rec.createdAt || Date.now(), timer: undefined });
    return true;
  },
  async updateSchedule(id, patch) {
    if (prisma) {
      const data = {};
      for (const key of ["status", "jobId", "error"]) if (patch[key] !== undefined) data[key] = patch[key];
      if (!Object.keys(data).length) return true;
      try {
        await prisma.scheduledTask.update({ where: { id }, data });
        return true;
      } catch (e) {
        logFailure("updateSchedule", e);
        return false;
      }
    }
    const s = mem.schedules.find((x) => x.id === id);
    if (!s) return false;
    Object.assign(s, patch);
    return true;
  },
  /** كل الجدولات، أو جدولات مالك واحد عند تمرير userId (التصفية في القاعدة). */
  async listSchedules({ userId } = {}) {
    if (prisma) {
      try {
        const rows = await prisma.scheduledTask.findMany({
          ...(userId !== undefined ? { where: { userId } } : {}),
          orderBy: { runAt: "asc" },
        });
        return rows.map(toSchedule);
      } catch (e) {
        logFailure("listSchedules", e);
        return [];
      }
    }
    return mem.schedules
      .filter((s) => userId === undefined || s.userId === userId)
      .map(({ timer, ...pub }) => pub);
  },

  // ── التقييمات ──
  /** إحصاء التقييمات: المتوسط + العدد + التوزيع 1..5 */
  async ratingStats() {
    try {
      return await readRatingStats();
    } catch (e) {
      logFailure("ratingStats", e);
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
    if (prisma) {
      try {
        await prisma.rating.upsert({
          where: { clientId: id },
          create: { clientId: id, stars: n },
          update: { stars: n },
        });
        return await readRatingStats();
      } catch (e) {
        logFailure("saveRating", e);
        throw dbError("تعذّر حفظ التقييم", 500);
      }
    }
    const row = mem.ratings.find((r) => r.clientId === id);
    if (row) row.stars = n;
    else mem.ratings.unshift({ clientId: id, stars: n, createdAt: Date.now() });
    if (mem.ratings.length > MAX_MEM_RATINGS) mem.ratings.length = MAX_MEM_RATINGS;
    return readRatingStats();
  },
  /** حذف صوت معيّن — حق سحب التقييم. false إن لم يوجد. */
  async deleteRating(clientId) {
    const id = String(clientId || "");
    if (prisma) {
      // deleteMany لا يرمي عند الغياب ⇒ الخطأ الحقيقي يصل للمتصل بدل ادّعاء النجاح
      return (await prisma.rating.deleteMany({ where: { clientId: id } })).count > 0;
    }
    const n = mem.ratings.length;
    mem.ratings = mem.ratings.filter((r) => r.clientId !== id);
    return mem.ratings.length < n;
  },

  /** حذف الصفوف المنتهية أجلها حسب جدول الاستبقاء الموثّق في LEGAL.md */
  async pruneExpired(now = Date.now()) {
    const cuts = {
      downloads: now - 180 * 86400_000,
      schedules: now - 30 * 86400_000,
      ratings: now - 365 * 86400_000,
    };
    if (prisma) {
      try {
        const [d, s, r] = await Promise.all([
          // صفوف قديمة من قبل إلغاء السجل المركزي — لا شيء يكتبها اليوم
          prisma.download.deleteMany({ where: { createdAt: { lt: new Date(cuts.downloads) } } }),
          prisma.scheduledTask.deleteMany({ where: { status: { not: "pending" }, createdAt: { lt: new Date(cuts.schedules) } } }),
          prisma.rating.deleteMany({ where: { createdAt: { lt: new Date(cuts.ratings) } } }),
        ]);
        return { downloads: d.count, schedules: s.count, ratings: r.count };
      } catch (e) {
        logFailure("pruneExpired", e);
        return { downloads: 0, schedules: 0, ratings: 0 };
      }
    }
    const s0 = mem.schedules.length;
    const r0 = mem.ratings.length;
    mem.schedules = mem.schedules.filter(
      (s) => (s.status || "pending") === "pending" || (s.createdAt || Date.now()) > cuts.schedules,
    );
    mem.ratings = mem.ratings.filter((r) => (r.createdAt || Date.now()) > cuts.ratings);
    return { downloads: 0, schedules: s0 - mem.schedules.length, ratings: r0 - mem.ratings.length };
  },
};
