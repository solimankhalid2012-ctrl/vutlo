/**
 * الخادم الحقيقي في عملية منفصلة: مجلد تنزيل مؤقت + قاعدة ذاكرة + بلا yt-dlp.
 * يغطي ما لا تراه اختبارات الوحدة: ترتيب الـmiddleware، /files، وأكواد الخروج.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const GUEST = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), Buffer.alloc(64, 1)]);
const LINK = "http://1.1.1.1:1/v"; // عنوان رقمي عام: يجتاز الحارس بلا DNS ولا اتصال

let tmp, port, base, child;

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, "127.0.0.1", () => { const { port: p } = s.address(); s.close(() => resolve(p)); });
});
const start = (extra = {}) => spawn(process.execPath, ["server/server.js"], {
  stdio: ["ignore", "pipe", "pipe"],
  env: {
    ...process.env, NODE_ENV: "development", HOST: "127.0.0.1", PORT: String(port), TRUST_PROXY: "0",
    DOWNLOAD_DIR: path.join(tmp, "files"), DATABASE_URL: "", YTDLP_BIN: path.join(tmp, "missing-yt-dlp"),
    SCAN_ENGINE: "off", HEAVY_MAX_PER_MIN: "100", WHATSAPP_APP_SECRET: "", ...extra,
  },
});
const exitCode = (proc) => new Promise((resolve) => proc.once("exit", (code) => resolve(code)));
const call = (route, { method = "GET", body, guest = GUEST, headers = {} } = {}) =>
  fetch(base + route, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), "X-Guest-Id": guest, ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
const upload = (name, bytes, headers = {}) =>
  fetch(`${base}/api/upload`, { method: "POST", headers: { "X-File-Name": encodeURIComponent(name), "X-Guest-Id": GUEST, ...headers }, body: bytes });

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vutlo-live-"));
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = start();
  let log = "";
  child.stderr.on("data", (d) => { log += d; });
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => { if (String(d).includes("Vutlo API on")) resolve(); });
    child.once("exit", (code) => reject(new Error(`server exited (${code})\n${log}`)));
  });
}, 40_000);

afterAll(async () => {
  if (child && child.exitCode === null) { const done = exitCode(child); child.kill("SIGKILL"); await done; }
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("/files — مخرجات المهام فقط", () => {
  it("لا يكشف بيانات الرفع ولا معرّف صاحبه لمن يملك رابط المشاركة", async () => {
    const up = await (await upload("a.png", PNG)).json();
    expect((await fetch(base + up.url)).status).toBe(200); // الرابط العام نفسه يعمل
    for (const leak of [`/files/uploads/${up.id}.meta.json`, `/files/uploads/${up.file}`, "/files/uploads/", "/files/uploads%2f" + up.id + ".meta.json"]) {
      const res = await fetch(base + leak);
      expect(res.status, leak).toBe(404);
      expect(await res.text(), leak).not.toContain(GUEST);
    }
  });

  it("يخدم من DOWNLOAD_DIR المضبوط ويخفي الملفات الجزئية", async () => {
    const dir = path.join(tmp, "files");
    fs.writeFileSync(path.join(dir, "job_a_b_0.5x_12.gif"), "gif");
    fs.writeFileSync(path.join(dir, "job_a_b.mp4.part"), "half");
    const ok = await fetch(`${base}/files/job_a_b_0.5x_12.gif`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect((await fetch(`${base}/files/job_a_b.mp4.part`)).status).toBe(404);
  });

  it("رابط الرفع قابل للتضمين في مواقع أخرى", async () => {
    const up = await (await upload("b.png", PNG)).json();
    expect((await fetch(base + up.url)).headers.get("cross-origin-resource-policy")).toBe("cross-origin");
  });
});

describe("طابور التحميل", () => {
  it("كلمة سر بمحرف NUL تُرفض ولا تجمّد خانات التزامن", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await call("/api/download", { method: "POST", body: { url: LINK, password: "a\u0000b" } });
      expect(res.status).toBe(400);
    }
    const health = await (await call("/api/health")).json();
    expect(health.queue).toMatchObject({ active: 0, waiting: 0 });
  });

  it("حالة المهمة لا تكشف مسارات القرص", async () => {
    const { jobId } = await (await call("/api/download", { method: "POST", body: { url: LINK } })).json();
    const text = await (await call(`/api/job/${jobId}`)).text();
    expect(text).not.toContain(tmp.split(path.sep).pop());
    expect((await call(`/api/job/${jobId}`, { guest: OTHER })).status).toBe(403);
  });
});

describe("الجدولة", () => {
  const runAt = () => new Date(Date.now() + 3600_000).toISOString();

  it("لا تعيد كلمة السر ولا تعرض جدولة ضيف لآخر", async () => {
    const made = await call("/api/schedule", { method: "POST", body: { url: LINK, runAt: runAt(), password: "S3CRET" } });
    expect(made.status).toBe(200);
    expect(await made.text()).not.toContain("S3CRET");
    const mine = await (await call("/api/schedules")).text();
    expect(mine).toContain("1.1.1.1");
    expect(mine).not.toContain("S3CRET");
    expect(await (await call("/api/schedules", { guest: OTHER })).json()).toEqual([]);
  });

  it("ترفض خيارات القص الخاطئة وقت الحفظ لا وقت التنفيذ", async () => {
    const res = await call("/api/schedule", { method: "POST", body: { url: LINK, runAt: runAt(), trimStart: 60, trimEnd: 10 } });
    expect(res.status).toBe(400);
  });
});

describe("رسائل الخطأ", () => {
  it("بلغة الواجهة: العربية أصلاً والإنجليزية لبقية اللغات", async () => {
    const send = (lang) => call("/api/download", { method: "POST", body: { url: "http://127.0.0.1/" }, headers: lang ? { "X-Lang": lang } : {} }).then((r) => r.json());
    expect((await send()).error).toBe("عنوان داخلي ممنوع");
    expect((await send("ar")).error).toBe("عنوان داخلي ممنوع");
    for (const lang of ["en", "fr", "de"]) expect((await send(lang)).error).toBe("Internal addresses are not allowed");
  });

  it("رفض الرفع يشرح السبب نصاً (كان «[object Object]»)", async () => {
    const ar = await (await upload("x.html", Buffer.from("<b>x</b>"))).json();
    expect(ar.error).toContain(".html");
    expect(ar.error).toMatch(/[\u0600-\u06ff]/);
    const en = await (await upload("x.html", Buffer.from("<b>x</b>"), { "X-Lang": "en" })).json();
    expect(en.error).toMatch(/^Extension \.html/);
  });

  it("جسم أكبر من الحد ⇒ 413 برسالة مفهومة", async () => {
    const res = await call("/api/contact", { method: "POST", body: { message: "x".repeat(300 * 1024) } });
    expect(res.status).toBe(413);
    expect((await res.json()).error).toContain("حجم الطلب");
  });
});

describe("إقلاع فاشل ⇒ كود خروج غير صفري", () => {
  it("المنفذ مستخدم", async () => {
    expect(await exitCode(start())).toBe(1);
  }, 30_000);

  it("إنتاج بسر أدمن ضعيف", async () => {
    expect(await exitCode(start({ NODE_ENV: "production", JWT_SECRET: "Zx9".repeat(12), ADMIN_JWT_SECRET: "weak" }))).not.toBe(0);
  }, 30_000);
});

describe("الإنتاج بلا قاعدة بيانات", () => {
  it("يُقلع ويقبل التنزيل والتقييم", async () => {
    const secret = "Zx9".repeat(12);
    const prodPort = await freePort();
    const prod = start({
      NODE_ENV: "production", PORT: String(prodPort), DOWNLOAD_DIR: path.join(tmp, "prod"),
      JWT_SECRET: `${secret}1`, ADMIN_JWT_SECRET: `${secret}2`, ADMIN_PASS_HASH: "scrypt$1",
    });
    try {
      await new Promise((resolve, reject) => {
        prod.stdout.on("data", (d) => { if (String(d).includes("Vutlo API on")) resolve(); });
        prod.once("exit", (code) => reject(new Error(`exited ${code}`)));
      });
      const api = (route, body) => fetch(`http://127.0.0.1:${prodPort}/api${route}`, {
        method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", "X-Guest-Id": GUEST }, body: body && JSON.stringify(body),
      });
      expect(await (await api("/health")).json()).toMatchObject({ ok: true, db: "memory" });
      expect((await (await api("/download", { url: LINK })).json()).jobId).toMatch(/^job_/);
      expect((await (await api("/rating", { stars: 5, clientId: "client-without-db" })).json()).count).toBe(1);
    } finally {
      const done = exitCode(prod); prod.kill("SIGKILL"); await done;
    }
  }, 40_000);
});
