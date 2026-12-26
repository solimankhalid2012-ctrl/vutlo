/** كل رسالة يعرضها الخادم للزائر لها ترجمة — وإلا رآها مستخدم بقية اللغات بالعربية. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { EN, translate, translateBody } from "../server/config/messages.js";

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []));

/** النصوص الثابتة داخل نداءات تصل إلى الزائر */
const CALLS = /(?:error: |httpError\(\d+, |schedError\(|userError\(|badRequest\(|dbError\(|SsrfError\(|failJob\(job, |publicError\(e, |pick\(\/.+\/i?,\s*)"([^"]*[\u0600-\u06ff][^"]*)"/g;

describe("ترجمة رسائل الخادم", () => {
  it("لا رسالة عربية معروضة بلا مقابل إنجليزي", () => {
    const missing = new Set();
    for (const file of walk("server")) {
      // passwords: سياسة كلمة سر الأدمن (سكربتات فقط) • ssrfProxy: ردود داخلية لـyt-dlp
      if (/(messages|passwords|ssrfProxy)\.js$/.test(file)) continue;
      for (const [, text] of fs.readFileSync(file, "utf8").matchAll(CALLS)) {
        if (/[\u0600-\u06ff]/.test(translate(text)) && !text.endsWith(": ")) missing.add(`${path.basename(file)}: ${text}`);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("الترجمات نفسها بلا عربية", () => {
    for (const [ar, en] of Object.entries(EN)) expect(en, ar).not.toMatch(/[\u0600-\u06ff]/);
  });

  it("الرسائل المتغيّرة", () => {
    expect(translate("الحد الأقصى 20 جدولة معلّقة")).toBe("At most 20 pending schedules");
    expect(translate("حجم الملف يتجاوز سقف الرفع 50MB")).toBe("The file exceeds the 50MB upload limit");
    expect(translate("يوتيوب رفض المحاولة 1 — إعادة محاولة بعد 4 ثانية")).toBe("YouTube refused attempt 1 — retrying in 4s");
    expect(translate("تعذّر تحويل الفيديو إلى GIF: خطأ FFmpeg")).toBe("Could not convert the video to a GIF: FFmpeg error");
  });

  it("يترجم حقول الرسائل فقط ولا يمسّ البيانات ولا الأصل", () => {
    const body = [{ title: "رابط مفقود", error: "رابط مفقود" }];
    expect(translateBody(body)).toEqual([{ title: "رابط مفقود", error: "Missing link" }]);
    expect(body[0].error).toBe("رابط مفقود");
    expect(translate("نص غير معروف")).toBe("نص غير معروف");
  });
});
