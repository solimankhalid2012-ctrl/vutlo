/**
 * UX-01 / LEG-06 — الاسم التجاري موحّد: Vutlo في الواجهة والملحق والmanifest،
 * بلا أثر لـ «VideoVault Pro» (بما في ذلك النص المقسّم على spans).
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const TEXT = /\.(js|jsx|json|html|css|webmanifest|svg|txt)$/i;

function collect(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...collect(p));
    else if (TEXT.test(name)) out.push(p);
  }
  return out;
}

describe("توحيد الاسم التجاري", () => {
  it("لا يوجد أي أثر لاسم VideoVault في الكود أو الأصول", () => {
    const files = ["index.html", ...collect(join(ROOT, "src")), ...collect(join(ROOT, "public")), ...collect(join(ROOT, "extension"))];
    const offenders = files.filter((f) => /Video\s*(<[^>]*>\s*)?Vault/i.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
