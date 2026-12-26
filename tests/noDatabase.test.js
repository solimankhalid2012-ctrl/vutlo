/** التنزيل لا يتوقف بسبب القاعدة: غائبة، أو لا تستجيب عند الإقلاع، أو اختفت أثناء التشغيل. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";

const client = vi.hoisted(() => ({ current: null }));
vi.mock("@prisma/client", () => ({ PrismaClient: class { constructor() { return client.current; } } }));

const outage = () => Object.assign(new Error("Can't reach database server at `postgres://u:TOPSECRET@h/db`"), { code: "P1001" });
const fakeClient = (over = {}) => ({ $connect: vi.fn(async () => {}), $disconnect: vi.fn(async () => {}), rating: {}, scheduledTask: {}, ...over });
const load = async () => { vi.resetModules(); return import("../server/services/db.js"); };

let logs;
beforeEach(() => {
  logs = [];
  for (const m of ["log", "warn", "error"]) vi.spyOn(console, m).mockImplementation((...a) => { logs.push(a.join(" ")); });
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DATABASE_URL", "postgres://u:TOPSECRET@h/db");
});
afterEach(() => vi.unstubAllEnvs());

describe("الخادم بلا قاعدة بيانات", () => {
  it("بلا DATABASE_URL في الإنتاج: يعمل من الذاكرة", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const { initDb, db } = await load();
    await initDb();
    expect(db.mode()).toBe("memory");
    expect((await db.saveRating("client-0001", 4)).average).toBe(4);
  });

  it("تعذّر الاتصال عند الإقلاع: لا يرمي ولا يكشف الرابط في السجل", async () => {
    client.current = fakeClient({ $connect: vi.fn(async () => { throw outage(); }) });
    const { initDb, db } = await load();
    await expect(initDb()).resolves.toBeUndefined();
    expect(db.mode()).toBe("memory");
    expect(logs.join("\n")).not.toContain("TOPSECRET");
  });

  it("اختفت أثناء التشغيل: الطلب نفسه يكتمل، ولا تُسأل مجدداً", async () => {
    const upsert = vi.fn(async () => { throw outage(); });
    client.current = fakeClient({ rating: { upsert } });
    const { initDb, db } = await load();
    await initDb();
    expect(db.mode()).toBe("postgres");
    expect(await db.saveRating("client-0002", 5)).toMatchObject({ count: 1, average: 5 });
    await db.saveRating("client-0003", 3);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(db.mode()).toBe("memory");
  });

  it("خطأ في صف واحد ليس انقطاعاً: القاعدة تبقى مستخدمة", async () => {
    client.current = fakeClient({ scheduledTask: { update: vi.fn(async () => { throw Object.assign(new Error("not found"), { code: "P2025" }); }) } });
    const { initDb, db } = await load();
    await initDb();
    expect(await db.updateSchedule("x", { status: "done" })).toBe(false);
    expect(db.mode()).toBe("postgres");
  });

  it("الحاوية تشغّل الخادم حتى لو فشل تجهيز الجداول", () => {
    const cmd = readFileSync("Dockerfile", "utf8").match(/^CMD .*$/m)[0];
    expect(cmd).not.toMatch(/db push[^;]*&& exec/);
    expect(cmd).toMatch(/\|\| echo [^;]*; fi; exec node server\/server\.js/);
  });
});
