/**
 * P0: لا ادعاء بحساب/مزامنة سحابية، ولا هوية قانونية نائبة في الواجهة.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const localesDir = path.resolve("src/locales");
const locales = readdirSync(localesDir).filter((f) => f.endsWith(".json"));

describe("اتساق الادعاءات في الواجهة", () => {
  it("كل اللغات تقول إن السجل محلي فقط", () => {
    for (const f of locales) {
      const data = JSON.parse(readFileSync(path.join(localesDir, f), "utf8"));
      const subtitle = String(data?.history?.subtitle || "");
      expect(subtitle, f).not.toMatch(/cloud|سحابة|ابری|bulut|nube|ענן|کلاؤڈ|Cloud|Nube/i);
      expect(subtitle.length, f).toBeGreaterThan(10);
    }
  });

  it("قائمة الميزات الحية لا تعد بمزامنة سحابية أو تسجيل دخول", () => {
    const src = readFileSync("src/data/features.js", "utf8");
    expect(src).not.toContain("وسحابياً إذا سجّلت الدخول");
    expect(src).not.toContain("and in the cloud when signed in");
  });

  it("الملفات القانونية المعروضة بلا عناصر نائبة أو نطاقات وهمية", () => {
    const files = [
      "src/data/legal.js", "src/pages/Legal.jsx", "src/pages/About.jsx",
      "src/components/common/Footer.jsx", "src/pages/MyData.jsx",
    ];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/\[LEGAL NAME\]|\[REGISTERED ADDRESS\]|\[DPO|vutlo\.example|@vutlo\.example/);
    }
  });
});
