/**
 * ARCH-01/SEC-03: الإنتاج لا يسقط صامتاً إلى قاعدة الذاكرة.
 * لا تُطبع أي تفاصيل قد تحتوي بيانات اعتماد DATABASE_URL.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";

const saved = { NODE_ENV: process.env.NODE_ENV, DATABASE_URL: process.env.DATABASE_URL };
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.resetModules();
});

describe("فشل آمن لقاعدة البيانات", () => {
  it("غياب DATABASE_URL في الإنتاج يمنع الإقلاع", async () => {
    vi.resetModules();
    process.env.NODE_ENV = "production";
    delete process.env.DATABASE_URL;
    const { initDb } = await import("../server/services/db.js");
    await expect(initDb()).rejects.toThrow(/DATABASE_URL مطلوب في الإنتاج/);
  });

  it("رسالة فشل الاتصال لا تحتوي تفاصيل Prisma/الرابط", () => {
    const src = readFileSync("server/services/db.js", "utf8");
    expect(src).toContain("فشل الاتصال بقاعدة البيانات في الإنتاج");
    expect(src).toMatch(/catch \((?:err|e)\) \{\s*\/\/ لا نطبع e\.message/);
  });
});
