/**
 * ARCH-01: Blueprint الإنتاج لا يقلع بسر أدمن مفقود، ولا يحمل قيماً سرية.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("أسرار النشر", () => {
  it("render.yaml يعلن ADMIN_JWT_SECRET وDATABASE_URL بلا قيم", () => {
    const yaml = readFileSync("render.yaml", "utf8");
    expect(yaml).toMatch(/-\s*key:\s*ADMIN_JWT_SECRET\s*\n\s*sync:\s*false/);
    expect(yaml).toMatch(/-\s*key:\s*DATABASE_URL\s*\n\s*sync:\s*false/);
    expect(yaml).not.toMatch(/ADMIN_JWT_SECRET:\s*\S/);
  });

  it("الفحص الأصلي يمنع الإقلاع بسر أدمن ضعيف في الإنتاج", () => {
    const src = readFileSync("server/config/security.js", "utf8");
    expect(src).toMatch(/if \(isProd && isWeak\(adminSecretRaw\)\) \{\s*throw/);
  });

  it(".env.example يترك الأسرار فارغة", () => {
    const env = readFileSync(".env.example", "utf8");
    expect(env).toMatch(/^ADMIN_JWT_SECRET=\s*$/m);
  });
});
