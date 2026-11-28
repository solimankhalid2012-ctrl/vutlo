// ─────────────────────────────────────────────
// db.js — طبقة قاعدة البيانات
// Prisma + SQLite افتراضياً (ملف دائم prisma/dev.db)،
// ويقبل PostgreSQL عبر DATABASE_URL، مع وضع ذاكرة كشبكة أمان.
// (نفس الواجهة في الحالات الثلاث — الكود الأعلى لا يتغير)
// ─────────────────────────────────────────────
import { hashPassword, validateEmail, validatePassword } from "../config/passwords.js";

let prisma = null;
let mode = "memory";

const uid = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/*كان هنا حساب أدن مزيّف بكلمة سر فارغة ⇒ في وضع الذاكرة كان يكفي أي بريد
   وكلمة فارغة لدخول كـadmin. كلمة سر الأدن الحقيقية تُدار عبر ADMIN_PASS_HASH
   في .env ولا علاقة لها بجدول المستخدمين. */
const mem = {
  history: [],
  users: [],
  schedules: [],
  ratings: [],
};

/** خطأ موحّد: 409 للبريد المكرر و400 لبقية أخطاء الإدخال (بدل تسريب Prisma) */
const dbError = (message, status = 400) => {
  const e = new Error(message);
  e.status = status;
  e.expose = true;
  return e;
};

/** خيارات الجدولة تُخزَّن كسلسلة JSON لأن SQLite لا يدعم نوع Json */
const parseOptions = (raw) => {
  if (raw && typeof raw === "object") return raw;
  try { return JSON.parse(raw || "{}"); } catch { return {}; }
};

/**
 * إحصاء صفوف التقييم — عود وسطي لرقم واحد (منزلة عشرية) + التوزيع 1..5
 * ليبنى عليه الرسم البياني. تُستخدم في المسارين (Prisma والذاكرة) فلا
 * تتكرّر القاعدة ولن يختلف الرقم بين البيئتين.
 */
const statsOf = (rows) => {
  const by = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  let count = 0;
  for (const r of rows) {
    const n = Number(r.stars);
    if (Number.isInteger(n) && n >= 1 && n <= 5) { by[n]++; total += n; count++; }
  }
  return { count, average: count ? Math.round((total / count) * 10) / 10 : 0, by };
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
    // نُخفي أي رابط postgres وأي رمز طويل قبل تسجيل نسخة مُطهّرة لل تشخيص.
    const safe = String(err?.message || err)
      .replace(/(postgres(?:ql)?:\/\/)[^\s]+/gi, "$1[redacted]")
      .replace(/[A-Za-z0-9_-]{32,}/g, "[redacted]");
    console.error(`[db] فشل اتصال Prisma (${err?.name || "Error"}): ${safe}`);
    if (isProd) throw new Error("[db] فشل الاتصال بقاعدة البيانات في الإنتاج — راجع DATABASE_URL دون طباعته");
    prisma = null;
    mode = "memory";
    console.error("[db] فشل الاتصال بـPrisma → وضع الذاكرة (تفاصيل الخطأ محذوفة عمداً)");
  }
}

/** إعادة تصدير للتوافق — المصدر الحقيقي في config/passwords.js (scrypt) */
export { hashPassword };

export const db = {
  mode: () => mode,

  // ── السجل ──
  async logHistory(e) {
    if (prisma) {
      try {
        await prisma.download.create({
          data: {
            url: e.url, title: e.title || "", thumbnail: e.thumbnail || "",
            format: e.format || "", quality: e.quality || "",
            kind: e.kind || "preview", status: e.status || "done",
            userId: e.userId || null, //لازم لعزل سجل كل مستخدم
          },
        });
        return;
      } catch (err) {
        //كان يُبتلع بصمت ⇒ السجل يضيع دون أي أثر
        console.error("[db] logHistory:", err?.message || err);
        return;
      }
    }
    mem.history.unshift({ id: uid("h"), at: Date.now(), ...e });
    mem.history = mem.history.slice(0, 500);
  },
  /** سجل مستخدم واحد فقط — يمنع تسريب سجل الآخرين عبر /api/history */
  async getHistoryForUser(userId, limit = 100) {
    if (!userId) return [];
    if (prisma) {
      try {
        const rows = await prisma.download.findMany({
          where: { userId }, orderBy: { createdAt: "desc" }, take: limit,
        });
        return rows.map((r) => ({
          id: r.id, url: r.url, title: r.title, thumbnail: r.thumbnail,
          format: r.format, quality: r.quality, kind: r.kind, status: r.status,
          userId: r.userId || null,
          at: new Date(r.createdAt).getTime(),
        }));
      } catch {}
    }
    return mem.history.filter((h) => h.userId === userId).slice(0, limit);
  },
  async getHistory(limit = 100) {
    if (prisma) {
      try {
        const rows = await prisma.download.findMany({ orderBy: { createdAt: "desc" }, take: limit });
        return rows.map((r) => ({
          id: r.id, url: r.url, title: r.title, thumbnail: r.thumbnail,
          format: r.format, quality: r.quality, kind: r.kind, status: r.status,
          userId: r.userId || null,
          at: new Date(r.createdAt).getTime(),
        }));
      } catch {}
    }
    return mem.history.slice(0, limit);
  },

  // ── المستخدمون ──
  async listUsers() {
    if (prisma) {
      try {
        return (await prisma.user.findMany({ orderBy: { createdAt: "desc" } }))
          .map((u) => ({ id: u.id, email: u.email, role: u.role, points: u.points, plan: u.plan || "free", age: u.age ?? null, createdAt: new Date(u.createdAt).getTime() }));
      } catch {}
    }
    return mem.users.map(({ password, ...u }) => u);
  },
  async createUser({ email, password = "", role = "user", plan = "free", age = null }) {
    const mail = validateEmail(email);
    if (!mail.ok) throw dbError(mail.error);
    //بدون تحقق كان بإمكان الأدن (أو أي نداء داخلي) إنشاء حساب بكلمة سر فارغة
    const pw = validatePassword(password);
    if (!pw.ok) throw dbError(pw.error);
    if (!["user", "admin"].includes(role)) throw dbError("دور غير صالح");
    if (!["free", "pro"].includes(plan)) throw dbError("خطة غير صالحة");
    // العمر: يُقصّ هنا أيضاً (لا نثق بواجهة العميل وحدها)
    let ageOut = null;
    if (age !== null && age !== undefined && age !== "") {
      const n = Number(age);
      if (!Number.isInteger(n) || n < 13 || n > 120) throw dbError("العمر يجب أن يكون بين 13 و 120");
      ageOut = n;
    }
    if (prisma) {
      try {
        const u = await prisma.user.create({ data: { email: mail.email, password: hashPassword(password), role, plan, age: ageOut } });
        return { id: u.id, email: u.email, role: u.role, points: u.points, plan: u.plan || "free", age: u.age ?? null };
      } catch (e) {
        if (/unique|already exists/i.test(String(e?.message))) throw dbError("البريد مسجّل مسبقاً", 409);
        console.error("[db] createUser:", e?.message || e);
        throw dbError("تعذّر إنشاء الحساب", 500);
      }
    }
    if (mem.users.some((u) => u.email === mail.email)) throw dbError("البريد مسجّل مسبقاً", 409);
    const u = { id: uid("u"), email: mail.email, password: hashPassword(password), role, points: 0, plan, age: ageOut, createdAt: Date.now() };
    mem.users.push(u);
    const { password: _pw, ...pub } = u;
    return pub;
  },
  async deleteUser(id) {
    if (prisma) { try { await prisma.user.delete({ where: { id } }); return true; } catch { return false; } }
    const n = mem.users.length;
    mem.users = mem.users.filter((u) => u.id !== id);
    return mem.users.length < n;
  },
  /** تحديث كلمة السر (للترقية من SHA-256 إلى scrypt) */
  async updatePassword(id, newPassword) {
    const hashed = hashPassword(newPassword);
    if (prisma) {
      try { await prisma.user.update({ where: { id }, data: { password: hashed } }); return true; } catch { return false; }
    }
    const u = mem.users.find((x) => x.id === id);
    if (!u) return false;
    u.password = hashed;
    return true;
  },
  /** بحث بالبريد (مع كلمة السر للتحقق) */
  async findUserByEmail(email, withPassword = false) {
    if (prisma) {
      try {
        const u = await prisma.user.findUnique({ where: { email } });
        if (!u) return null;
        return withPassword
          ? { id: u.id, email: u.email, password: u.password, role: u.role, points: u.points, plan: u.plan || "free", age: u.age ?? null }
          : { id: u.id, email: u.email, role: u.role, points: u.points, plan: u.plan || "free", age: u.age ?? null };
      } catch { return null; }
    }
    const u = mem.users.find((x) => x.email === email);
    if (!u) return null;
    const { password, ...pub } = u;
    return withPassword ? { ...pub, password } : pub;
  },
  async findUserById(id, withPassword = false) {
    if (!id) return null;
    if (prisma) {
      try {
        const u = await prisma.user.findUnique({ where: { id } });
        if (!u) return null;
        const pub = {
          id: u.id, email: u.email, role: u.role, points: u.points,
          plan: u.plan || "free", age: u.age ?? null, createdAt: u.createdAt.toISOString(),
        };
        return withPassword ? { ...pub, password: u.password } : pub;
      } catch { return null; }
    }
    //كان يعيد كائن الذاكرة كاملاً ⇒ hash الكلمة ينتقل لأي مستدعٍ (تسريب عرضي)
    const u = mem.users.find((x) => x.id === id);
    if (!u) return null;
    const { password: _pw, ...pub } = u;
    return withPassword ? { ...pub, password: _pw } : pub;
  },
  /**ترقية/تخفيض الخطة (free | pro) — تُدار من لوحة الأدمن */
  async setUserPlan(id, plan) {
    if (!["free", "pro"].includes(plan)) throw dbError("خطة غير صالحة");
    if (prisma) {
      try { await prisma.user.update({ where: { id }, data: { plan } }); return true; } catch { return false; }
    }
    const u = mem.users.find((x) => x.id === id);
    if (!u) return false;
    u.plan = plan;
    return true;
  },
  /**إضافة نقاط */
  async addPoints(id, n) {
    if (prisma) {
      try {
        const u = await prisma.user.update({ where: { id }, data: { points: { increment: n } } });
        return u.points;
      } catch { return null; }
    }
    const u = mem.users.find((x) => x.id === id);
    if (!u) return null;
    u.points += n;
    return u.points;
  },

  // ──المهام المجدولة ──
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
      } catch { return false; }
    }
    mem.schedules.push({ ...rec, createdAt: rec.createdAt || Date.now(), timer: undefined });
    return true;
  },
  async updateSchedule(id, patch) {
    if (prisma) {
      try {
        const data = {};
        if (patch.status !== undefined) data.status = patch.status;
        if (patch.jobId !== undefined) data.jobId = patch.jobId;
        if (patch.error !== undefined) data.error = patch.error;
        if (!Object.keys(data).length) return true;
        await prisma.scheduledTask.update({ where: { id }, data });
        return true;
      } catch { return false; }
    }
    const s = mem.schedules.find((x) => x.id === id);
    if (!s) return false;
    Object.assign(s, patch);
    return true;
  },
  async listSchedules() {
    if (prisma) {
      try {
        const rows = await prisma.scheduledTask.findMany({ orderBy: { runAt: "asc" } });
        return rows.map((r) => ({
          id: r.id, url: r.url, runAt: r.runAt.toISOString(),
          options: parseOptions(r.options), status: r.status,
          jobId: r.jobId || null, error: r.error || null,
          userId: r.userId || null,
          createdAt: new Date(r.createdAt).getTime(),
        }));
      } catch { return []; }
    }
    return mem.schedules.map(({ timer, ...pub }) => pub);
  },
  async deleteSchedule(id) {
    if (prisma) {
      try { await prisma.scheduledTask.delete({ where: { id } }); return true; } catch { return false; }
    }
    const n = mem.schedules.length;
    mem.schedules = mem.schedules.filter((x) => x.id !== id);
    return mem.schedules.length < n;
  },

  // ──التقييمات ──
  /** إحصاء التقييمات: المتوسط + العدد + التوزيع 1..5 (يعمل في الوضعين) */
  async ratingStats() {
    if (prisma) {
      try {
        return statsOf(await prisma.rating.findMany({ select: { stars: true } }));
      } catch (e) {
        console.error("[db] ratingStats:", e?.message || e);
      }
    }
    return statsOf(mem.ratings);
  },
  /**
   * صوت واحد لكل معرّف متصفح: لو غيّر رأيه لاحقاً يُحدَّث سطره ولا يُضاف
   * سطر جديد — وإلا لصار العدّاد = عدد مرّات الضغط لا عدد المستخدمين.
   */
  async saveRating(clientId, stars) {
    const id = String(clientId || "").trim();
    // uuid من crypto.randomUUID() هو 36 خانة؛ نسمح بـ64 عكس نمط آخر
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
        return statsOf(await prisma.rating.findMany({ select: { stars: true } }));
      } catch (e) {
        console.error("[db] saveRating:", e?.message || e);
        throw dbError("تعذّر حفظ التقييم", 500);
      }
    }
    const row = mem.ratings.find((r) => r.clientId === id);
    if (row) row.stars = n;
    else mem.ratings.unshift({ clientId: id, stars: n, createdAt: Date.now() });
    if (mem.ratings.length > 5000) mem.ratings.length = 5000;
    return statsOf(mem.ratings);
  },
  /** حذف صوت معين — حق سحب التقييم + الاختبارات */
  async deleteRating(clientId) {
    const id = String(clientId || "");
    if (prisma) { try { await prisma.rating.delete({ where: { clientId: id } }); return true; } catch { return false; } }
    const n = mem.ratings.length;
    mem.ratings = mem.ratings.filter((r) => r.clientId !== id);
    return mem.ratings.length < n;
  },

  // ── حقوق البيانات (تصدير / تصحيح / حذف / استبقاء) ──
  /** كل بيانات المستخدم القابلة للتصدير بصيغة JSON */
  async getAccountData(userId) {
    if (!userId) return null;
    const u = await this.findUserById(userId);
    if (!u) return null;
    const downloads = await this.getHistoryForUser(userId, 10000);
    const schedules = (await this.listSchedules()).filter((s) => s.userId === userId);
    return {
      exportedAt: new Date().toISOString(),
      profile: {
        id: u.id, email: u.email, age: u.age ?? null, role: u.role,
        plan: u.plan || "free", points: u.points,
        createdAt: u.createdAt ?? null,
      },
      downloads,
      scheduledTasks: schedules,
      note: "التقييم مرتبط بمعرّف المتصفح لا بالحساب؛ سحبه يتم من صفحة بياناتي.",
    };
  },

  /** تصحيح البريد والعمر (المادة 16 GDPR) — يتحقق من التفرد هنا أيضاً */
  async updateProfile(id, patch = {}) {
    const data = {};
    if (patch.email !== undefined) {
      const mail = validateEmail(patch.email);
      if (!mail.ok) throw dbError(mail.error);
      data.email = mail.email;
    }
    if (patch.age !== undefined) {
      const n = Number(patch.age);
      if (!Number.isInteger(n) || n < 13 || n > 120) throw dbError("العمر يجب أن يكون بين 13 و 120");
      data.age = n;
    }
    if (!Object.keys(data).length) return this.findUserById(id);
    if (prisma) {
      try {
        const u = await prisma.user.update({ where: { id }, data });
        return { id: u.id, email: u.email, age: u.age ?? null, role: u.role, plan: u.plan || "free", points: u.points };
      } catch (e) {
        if (/unique|already exists/i.test(String(e?.message))) throw dbError("البريد مسجّل مسبقاً", 409);
        console.error("[db] updateProfile:", e?.message || e);
        throw dbError("تعذّر تحديث البيانات", 500);
      }
    }
    const u = mem.users.find((x) => x.id === id);
    if (!u) return null;
    if (data.email && mem.users.some((x) => x.id !== id && x.email === data.email)) throw dbError("البريد مسجّل مسبقاً", 409);
    Object.assign(u, data);
    const { password: _pw, ...pub } = u;
    return pub;
  },

  /** حذف الحساب وكل صفوفه المرتبطة (المادة 17 GDPR) */
  async deleteAccountData(id) {
    if (!id) return false;
    if (prisma) {
      try {
        await prisma.$transaction([
          prisma.download.deleteMany({ where: { userId: id } }),
          prisma.scheduledTask.deleteMany({ where: { userId: id } }),
          prisma.user.delete({ where: { id } }),
        ]);
        return true;
      } catch (e) {
        console.error("[db] deleteAccountData:", e?.message || e);
        return false;
      }
    }
    mem.history = mem.history.filter((h) => h.userId !== id);
    mem.schedules = mem.schedules.filter((s) => s.userId !== id);
    const n = mem.users.length;
    mem.users = mem.users.filter((u) => u.id !== id);
    return mem.users.length < n;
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
          prisma.download.deleteMany({ where: { createdAt: { lt: new Date(cuts.downloads) } } }),
          prisma.scheduledTask.deleteMany({ where: { status: { not: "pending" }, createdAt: { lt: new Date(cuts.schedules) } } }),
          prisma.rating.deleteMany({ where: { createdAt: { lt: new Date(cuts.ratings) } } }),
        ]);
        return { downloads: d.count, schedules: s.count, ratings: r.count };
      } catch (e) {
        console.error("[db] pruneExpired:", e?.message || e);
        return { downloads: 0, schedules: 0, ratings: 0 };
      }
    }
    const d0 = mem.history.length;
    const s0 = mem.schedules.length;
    const r0 = mem.ratings.length;
    mem.history = mem.history.filter((h) => (h.at || 0) > cuts.downloads);
    mem.schedules = mem.schedules.filter(
      (s) => (s.status || "pending") === "pending" || (s.createdAt || Date.now()) > cuts.schedules,
    );
    mem.ratings = mem.ratings.filter((r) => (r.createdAt || Date.now()) > cuts.ratings);
    return { downloads: d0 - mem.history.length, schedules: s0 - mem.schedules.length, ratings: r0 - mem.ratings.length };
  },
};
