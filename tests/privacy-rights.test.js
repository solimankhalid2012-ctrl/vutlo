/**
 * حقوق الضيف بعد إلغاء الحسابات:
 *  - لا /api/auth/* ولا /api/history ولا نقاط ولا سجل مركزي للروابط.
 *  - معرّف التبويب (vv-guest / X-Guest-Id) هو كل ما يربط المهمة بصاحبها.
 *  - سحب التقييم يبقى حقاً قابلاً للتنفيذ من الخادم.
 *  - توكن الأدمن منفصل بجمهور (audience) وسر مستقل.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const clientId = `vitest-guest-${Math.random().toString(36).slice(2, 12)}`;
const UUID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

let server;
let base;
const call = async (pathName, { method = "GET", body } = {}) => {
  const res = await fetch(`${base}${pathName}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

beforeAll(async () => {
  const { default: ratingRoutes } = await import("../server/routes/ratingRoutes.js");
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/rating", ratingRoutes);
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  if (server) await new Promise((r) => server.close(r));
});

describe("لا حسابات ولا سجل مركزي", () => {
  it("مسارات المصادقة العامة وحقوق الحساب أُزيلت من المصدر", () => {
    const serverSrc = read("server/server.js");
    expect(serverSrc).not.toContain('app.use("/api/auth"');
    expect(serverSrc).not.toContain('app.get("/api/history"');
    expect(fs.existsSync(path.join(root, "server/routes/authRoutes.js"))).toBe(false);
    for (const f of ["src/pages/Login.jsx", "src/pages/Register.jsx", "src/services/authApi.js"]) {
      expect(fs.existsSync(path.join(root, f)), f).toBe(false);
    }
  });

  it("اكتمال التحميل لم يعد يكتب نقاطاً ولا سجل تحميلات في القاعدة", () => {
    const src = read("server/services/ytdlpService.js");
    expect(src).not.toContain("addPoints");
    expect(src).not.toContain("logHistory");
  });

  it("صفحة الحقوق تعمل على بيانات المتصفح بلا توكن مستخدم", () => {
    const src = read("src/pages/MyData.jsx");
    expect(src).toContain('localStorage.removeItem("vv-history")');
    expect(src).toContain("withdrawRating");
    expect(src).not.toContain("authApi");
  });
});

describe("هوية الضيف (X-Guest-Id)", () => {
  it("الخادم يقبل UUID فقط ويرفض القيم المزوّرة أو الغائبة", async () => {
    const { guestId } = await import("../server/middleware/guest.js");
    const req = (v) => ({ get: () => v });
    expect(guestId(req(UUID))).toBe(UUID);
    expect(guestId(req(UUID.toUpperCase()))).toBe(UUID.toUpperCase());
    expect(guestId(req("admin"))).toBeNull();
    expect(guestId(req(""))).toBeNull();
  });

  it("الواجهة تخزّن المعرّف في sessionStorage وترسله كترويسة", async () => {
    sessionStorage.clear();
    const { guestId, guestHeaders } = await import("../src/utils/guest.js");
    const id = guestId();
    expect(id).toMatch(/^[a-f0-9-]{36}$/i);
    expect(sessionStorage.getItem("vv-guest")).toBe(id);
    expect(guestId()).toBe(id); // ثابت داخل التبويب
    expect(guestHeaders()).toEqual({ "X-Guest-Id": id });
    expect(localStorage.getItem("vv-guest")).toBeNull(); // لا تتبّع دائم
  });
});

describe("المادة 17 — سحب التقييم بلا حساب", () => {
  it("التصويت ثم السحب يحذفان المعرّف فعلياً", async () => {
    const before = await call("/api/rating", { method: "POST", body: { stars: 5, clientId } });
    expect(before.status).toBe(200);
    const after = await call("/api/rating", { method: "DELETE", body: { clientId } });
    expect(after.status).toBe(200);
    expect(after.body.by[5]).toBe(before.body.by[5] - 1);
    const { db } = await import("../server/services/db.js");
    expect(await db.deleteRating(clientId)).toBe(false);
  });
});

describe("العزل بين الأدمن والجمهور", () => {
  it("توكن بجمهور آخر أو سر آخر مرفوض تماماً", async () => {
    process.env.ADMIN_JWT_SECRET = "privacy-test-admin-secret-0123456789";
    vi.resetModules();
    const { signAdmin, optionalAdmin } = await import("../server/middleware/adminAuth.js");
    const jwt = (await import("jsonwebtoken")).default;
    const ok = signAdmin("admin@test.invalid");
    expect(optionalAdmin({ headers: { authorization: `Bearer ${ok}` } })?.role).toBe("admin");

    const userToken = jwt.sign({ role: "user" }, "some-other-secret-0123456789", { audience: "vutlo-user" });
    expect(optionalAdmin({ headers: { authorization: `Bearer ${userToken}` } })).toBeNull();
    expect(optionalAdmin({ headers: {} })).toBeNull();
    delete process.env.ADMIN_JWT_SECRET;
  });
});
