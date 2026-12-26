/** ما كان يوقف التنزيل عن كل الزوار: حدّ مشترك، وتحليلات متزامنة تخنق بعضها. */
import { describe, it, expect, vi } from "vitest";
import express from "express";
import { once } from "node:events";

const fake = vi.hoisted(() => ({ running: 0, peak: 0, calls: [], reply: null }));
vi.mock("child_process", async (original) => ({
  ...(await original()),
  execFile: (_cmd, args, _opts, cb) => {
    const url = args.at(-1);
    fake.calls.push(url);
    fake.running += 1;
    fake.peak = Math.max(fake.peak, fake.running);
    setTimeout(() => {
      fake.running -= 1;
      const [error, stdout] = fake.reply(url);
      cb(error, { stdout, stderr: error?.stderr || "" });
    }, 25);
  },
}));

const { fairLimiter } = await import("../server/config/limits.js");
const { clientIpFromRequest, announcedIp } = await import("../server/config/trustProxy.js");
const { getVideoInfo, explainFailure, ytdlpHealth } = await import("../server/services/ytdlpService.js");

const guest = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("حدود لكل زائر", () => {
  it("زائر استنفد حدّه لا يوقف غيره من العنوان نفسه، وتبديل المعرّفات له سقف", async () => {
    const app = express();
    app.use(fairLimiter({ windowMs: 60_000, max: 2, message: "كفى" }), (_req, res) => res.json({ ok: true }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const hit = async (id) => (await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: { "X-Guest-Id": id } })).status;
    try {
      expect([await hit(guest(1)), await hit(guest(1)), await hit(guest(1))]).toEqual([200, 200, 429]);
      expect(await hit(guest(2))).toBe(200);
      const rotating = [];
      for (let i = 10; i < 40; i++) rotating.push(await hit(guest(i)));
      expect(rotating).toContain(429);
    } finally { await new Promise((r) => server.close(r)); }
  });

  it("على Render: CF-Connecting-IP لا آخر وسيط، وخارجه يُهمل لأنه قابل للتزوير", () => {
    const req = { socket: { remoteAddress: "10.0.0.9" }, headers: { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4, 10.0.0.1" } };
    expect(clientIpFromRequest(req, 1, { RENDER: "true" })).toBe("203.0.113.7");
    expect(clientIpFromRequest(req, 1, {})).toBe("10.0.0.1");
    expect(clientIpFromRequest({ ...req, headers: { "cf-connecting-ip": "junk" } }, 0, { RENDER: "true" })).toBe("10.0.0.9");
  });

  it("العنوان المعلن من Vercel، وقيمة تالفة تعود للعنوان الموثوق", () => {
    expect(announcedIp({ ip: "9.9.9.9", headers: { "x-vercel-forwarded-for": "198.51.100.4", "x-forwarded-for": "8.8.8.8" } })).toBe("198.51.100.4");
    expect(announcedIp({ ip: "9.9.9.9", headers: { "x-forwarded-for": "<script>" } })).toBe("9.9.9.9");
  });
});

describe("تحليل الروابط بالدور", () => {
  const info = (url) => [null, JSON.stringify({ id: url, title: url, duration: 5 })];
  const link = (n) => `https://93.184.216.34/v${n}`;

  it("ثمانية زوار معاً: اثنان في كل مرة والكل ينجح", async () => {
    fake.reply = info; fake.peak = 0;
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => getVideoInfo(link(i))));
    expect(results.map((r) => r.title)).toEqual(Array.from({ length: 8 }, (_, i) => link(i)));
    expect(fake.peak).toBe(2);
  });

  it("الرابط نفسه مرتين معاً = عملية واحدة", async () => {
    fake.reply = info; fake.calls = [];
    await Promise.all([getVideoInfo(link("same")), getVideoInfo(link("same"))]);
    expect(fake.calls).toHaveLength(1);
  });

  it("المهلة رسالة واضحة، والخانة تتحرر بعدها", async () => {
    fake.reply = () => [Object.assign(new Error("Command failed"), { killed: true, signal: "SIGTERM" })];
    await expect(getVideoInfo(link("slow"))).rejects.toMatchObject({ status: 504, expose: true });
    fake.reply = info;
    await expect(Promise.all([1, 2, 3].map((n) => getVideoInfo(link(`after${n}`))))).resolves.toHaveLength(3);
  });

  it("أسباب المواقع مفهومة لا نصاً تقنياً", () => {
    expect(explainFailure("ERROR: [vimeo] 1: The web client only works when logged-in. Use --cookies", 1)).toContain("تسجيل الدخول");
    expect(explainFailure("ERROR: [Reddit] x: Account authentication is required.", 1)).toContain("تسجيل الدخول");
    expect(explainFailure("ERROR: The extractor is attempting impersonation, but none of these impersonate targets are available", 1)).toContain("خوادم الاستضافة");
  });

  it("فحص الصحة لا ينتظر المحرك", () => {
    fake.reply = () => [null, "2026.12.12"];
    expect(ytdlpHealth()).toMatchObject({ version: null });
  });
});
