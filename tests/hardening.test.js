/**
 * حراس خفيفة لإصلاحات التصلب التي يصعب اختبارها سلوكاً في jsdom:
 * موافقة QR الصريحة، وترويسات ملفات التحميل، وعدم كشف مسارات التنفيذ.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

describe("تصلب الواجهة والخادم", () => {
  it("QR لا يُنشأ إلا بعد موافقة صريحة", () => {
    const src = read("src/pages/History.jsx");
    expect(src).toContain("qrAllowed");
    expect(src).toMatch(/qr\s*&&\s*!qrAllowed/);
    expect(src).toMatch(/qr\s*&&\s*qrAllowed/);
    expect(src).toContain("api.qrserver.com");
  });

  it("ملفات /files لا تُخزَّن في الكاش وتُقدَّم كمرفقات", () => {
    const src = read("server/server.js");
    expect(src).toContain('Cache-Control", "private, no-store, max-age=0');
    expect(src).toContain("Content-Disposition");
    expect(src).toContain("attachment;");
  });

  it("حالة النظام لا تعيد مسارات التنفيذ الداخلية", () => {
    const engine = read("server/services/fileScanEngine/engine.js");
    expect(engine).not.toContain("cmd: pythonCached.cmd");
    expect(engine).not.toContain("cppBinary: cppCached || null");
    const ytdlp = read("server/services/ytdlpService.js");
    expect(ytdlp).not.toContain("bin: YTDLP");
  });

  it("كلمة السر لا تُحفظ في التخزين الدائم", () => {
    const src = read("src/hooks/useAdvOptions.js");
    expect(src).toContain("delete persisted.password");
  });

  it("لا يُعلن الموقع كتطبيق قابل للتثبيت بلا service worker", () => {
    expect(read("index.html")).not.toContain('rel="manifest"');
  });

  it("تقرير المسح محمي بملكية الضيف أيضاً", () => {
    const src = read("server/routes/uploadRoutes.js");
    const report = src.slice(
      src.indexOf('uploadApiRoutes.get("/upload/:id"'),
      src.indexOf('uploadApiRoutes.post("/gif-local"'),
    );
    expect(report).toContain("guestId(req)");
    expect(report).toContain("403");
  });
});
