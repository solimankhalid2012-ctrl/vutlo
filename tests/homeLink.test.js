/** الربط بالخادم المنزلي: الهوية، ما يُحوَّل، تمرير الملفات، والانقطاع. */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import express from "express";
import { once } from "node:events";
import { createHelperKeys, helperRequestOk, publicKeyOf, signHelperRequest } from "../server/config/helperKey.js";
import { createAgent, taskAllowed } from "../server/services/homeAgent.js";

const keys = createHelperKeys();
process.env.HELPER_PUBLIC_KEY = keys.publicKey;
const { homeRoutes, homeGateway, homeOnline, prefersHome, rememberHome, askHome } = await import("../server/services/homeLink.js");

const listen = async (app) => { const s = app.listen(0, "127.0.0.1"); await once(s, "listening"); return [s, `http://127.0.0.1:${s.address().port}`]; };
const FILE = Buffer.from(Array.from({ length: 300_000 }, (_, i) => i % 251));
const seen = [];
let siteServer, site, homeServer, home, agent;

beforeAll(async () => {
  const homeApp = express().use(express.json());
  homeApp.use((req, _res, next) => { seen.push([req.method, req.path, req.get("x-guest-id")]); next(); });
  homeApp.post("/api/info", (req, res) => res.json({ title: "من المنزل", url: req.body.url }));
  homeApp.post("/api/download", (_req, res) => res.json({ jobId: "job_habc_123" }));
  homeApp.get("/api/job/:id", (req, res) => (req.get("x-guest-id") === "me" ? res.json({ status: "done" }) : res.status(403).json({ error: "لا" })));
  homeApp.get("/files/:name", (_req, res) => { res.set({ "Content-Type": "video/mp4", "X-Internal": "secret" }); res.send(FILE); });
  [homeServer, home] = await listen(homeApp);

  const siteApp = express();
  siteApp.use("/api", homeRoutes);
  siteApp.use(express.json(), homeGateway);
  siteApp.use((_req, res) => res.json({ handledBy: "site" }));
  [siteServer, site] = await listen(siteApp);
});
afterAll(() => { agent?.stop(); siteServer.closeAllConnections(); siteServer.close(); homeServer.close(); });
beforeEach(() => { seen.length = 0; });

const post = (path, body, headers = {}) => fetch(site + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
const YT = "https://www.youtube.com/watch?v=x";

describe("بلا جهاز متصل", () => {
  it("الموقع يعالج يوتيوب بنفسه، ومهمة منزلية سابقة لها رسالة واضحة", async () => {
    expect(homeOnline()).toBe(false);
    expect(await (await post("/api/info", { url: YT })).json()).toEqual({ handledBy: "site" });
    const res = await fetch(`${site}/api/job/job_habc_123`);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toContain("الخادم المساعد");
  });
});

describe("الهوية", () => {
  const sign = (over = {}) => {
    const h = signHelperRequest(over.key || keys.privatePem, "GET", over.path || "/api/helper/next", over.now);
    return Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
  };
  const ok = (headers, method = "GET") => helperRequestOk({ method, path: "/api/helper/next", headers });

  it("توقيع هذا الجهاز لهذا الطلب وفي وقته فقط", () => {
    expect(publicKeyOf(keys.privatePem)).toBe(keys.publicKey);
    expect(ok(sign())).toBe(true);
    expect(ok(sign(), "POST")).toBe(false);
    expect(ok(sign({ path: "/api/helper/reply/1" }))).toBe(false);
    expect(ok(sign({ now: Date.now() - 10 * 60_000 }))).toBe(false);
    expect(ok(sign({ key: createHelperKeys().privatePem }))).toBe(false);
    expect(ok({})).toBe(false);
  });

  it("طلب بلا توقيع مرفوض ولا يُظهر الجهاز متصلاً", async () => {
    expect((await fetch(`${site}/api/helper/next`)).status).toBe(403);
    expect((await fetch(`${site}/api/helper/reply/x`, { method: "POST", body: "x" })).status).toBe(403);
    expect(homeOnline()).toBe(false);
  });
});

describe("الجهاز ينفّذ التنزيل فقط", () => {
  it("لا أدمن ولا رفع ولا خروج من المسار ولا مهام الموقع", () => {
    for (const [m, p] of [["POST", "/api/info"], ["GET", "/api/job/job_ha1_b2"], ["GET", "/files/job_ha1_b2_converted.mp3"]]) expect(taskAllowed(m, p), p).toBe(true);
    for (const [m, p] of [
      ["GET", "/api/admin/stats"], ["POST", "/api/admin/login"], ["POST", "/api/upload"], ["GET", "/files/../.env"], ["GET", "/files/uploads/x"],
      ["GET", "/api/job/job_mabc_1"], ["GET", "/api/info"], ["GET", "http://10.0.0.1/"], ["POST", "/api/save-desktop"],
    ]) expect(taskAllowed(m, p), p).toBe(false);
  });
});

describe("الجهاز متصل", () => {
  beforeAll(async () => {
    agent = createAgent({ gateway: site, local: home, privateKey: keys.privatePem, chunkBytes: 64 * 1024 });
    agent.start(2);
    await vi.waitFor(() => expect(homeOnline()).toBe(true));
  });

  it("يعلن حالته الحقيقية: متصل، مرفوض، أو لا يصل", async () => {
    expect(await agent.check()).toBe("connected");
    const other = (over) => createAgent({ gateway: site, local: home, privateKey: keys.privatePem, ...over }).check();
    expect(await other({ privateKey: createHelperKeys().privatePem })).toBe("rejected");
    expect(await other({ gateway: "http://127.0.0.1:9" })).toBe("unreachable");
  });

  it("يوتيوب يذهب إليه، وغيره يبقى في الموقع", async () => {
    expect(await (await post("/api/info", { url: YT }, { "X-Guest-Id": "me" })).json()).toEqual({ title: "من المنزل", url: YT });
    expect(seen).toEqual([["POST", "/api/info", "me"]]);
    expect(await (await post("/api/info", { url: "https://archive.org/x" })).json()).toEqual({ handledBy: "site" });
    expect(await (await post("/api/info", { url: "https://notyoutube.com/x" })).json()).toEqual({ handledBy: "site" });
  });

  it("رابط رفضه مصدره من الاستضافة يُتذكّر", () => {
    const url = "https://example.org/v";
    expect(prefersHome(url)).toBe(false);
    rememberHome(url);
    expect(prefersHome(url)).toBe(true);
    expect(prefersHome(url, Date.now() + 7 * 3600_000)).toBe(false);
  });

  it("ملكية المهمة تبقى للزائر نفسه", async () => {
    expect((await fetch(`${site}/api/job/job_habc_123`, { headers: { "X-Guest-Id": "me" } })).status).toBe(200);
    expect((await fetch(`${site}/api/job/job_habc_123`)).status).toBe(403);
  });

  it("ملف على دفعات يصل بايتاً ببايت، بلا ترويسات داخلية", async () => {
    const res = await fetch(`${site}/files/job_habc_123.mp4`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe(String(FILE.length));
    expect(res.headers.get("x-internal")).toBeNull();
    expect(Buffer.from(await res.arrayBuffer()).equals(FILE)).toBe(true);
  });

  it("الجدولة تطلب من الخادم مباشرة", async () => {
    const { status, body } = await askHome({ method: "POST", path: "/api/download", headers: { "content-type": "application/json" }, body: "{}" });
    expect([status, body.jobId]).toEqual([200, "job_habc_123"]);
  });

  it("عشرون زائراً معاً: لكل واحد ردّه", async () => {
    const urls = Array.from({ length: 20 }, (_, i) => `${YT}${i}`);
    const got = await Promise.all(urls.map(async (url) => (await (await post("/api/info", { url })).json()).url));
    expect(got).toEqual(urls);
  });
});
