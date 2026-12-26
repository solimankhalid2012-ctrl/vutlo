/**
 * SEC-02 — وكيل yt-dlp المحلي: إعادة التحقق من كل قفزة (302) ومنع
 * الاتصال داخلياً حتى لو تغيّرت نتائج DNS بعد الفحص الأول.
 */
import { describe, it, expect, afterAll } from "vitest";
import http from "node:http";
import { once } from "node:events";
import { createSsrfProxy, closeSsrfProxy, getSsrfProxyUrl } from "../server/config/ssrfProxy.js";
import { assertSafeTarget, SsrfError } from "../server/config/ssrfGuard.js";

function requestThroughProxy(port, target, auth, method = "GET") {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1", port, path: target, method,
      headers: auth ? { "Proxy-Authorization": auth } : {},
    }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { body += c; });
      res.on("end", () => resolve({ status: res.statusCode, body, location: res.headers.location, challenge: res.headers["proxy-authenticate"] }));
    });
    req.on("error", reject);
    req.end();
  });
}

function authFromUrl(url) {
  const u = new URL(url);
  return `Basic ${Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString("base64")}`;
}

let defaultProxy;
afterAll(async () => {
  await closeSsrfProxy();
  if (defaultProxy) await new Promise((resolve) => defaultProxy.close(resolve));
});

describe("وكيل SSRF المحلي", () => {
  it("يعيد التحقق من عنوان إعادة التوجيه ويمنع القفزة الداخلية", async () => {
    const target = http.createServer((req, res) => {
      if (req.url === "/start") {
        res.writeHead(302, { Location: "http://127.0.0.1:9/internal" });
        return res.end();
      }
      res.writeHead(200);
      res.end("internal reached");
    });
    target.listen(0, "127.0.0.1");
    await once(target, "listening");
    const targetPort = target.address().port;

    const calls = [];
    const validate = async (raw) => {
      calls.push(raw);
      if (raw.includes("/internal")) throw new SsrfError("قفزة داخلية ممنوعة");
      return { url: raw, host: "127.0.0.1", addresses: ["127.0.0.1"] };
    };
    const proxy = createSsrfProxy({ validate });
    proxy.listen(0, "127.0.0.1");
    await once(proxy, "listening");
    defaultProxy = proxy;

    const auth = authFromUrl(await getSsrfProxyUrl());
    const first = await requestThroughProxy(proxy.address().port, `http://127.0.0.1:${targetPort}/start`, auth);
    expect(first.status).toBe(302);
    expect(first.location).toContain("/internal");

    const second = await requestThroughProxy(proxy.address().port, "http://127.0.0.1:9/internal", auth);
    expect(second.status).toBe(403);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain("internal");

    await new Promise((resolve) => proxy.close(resolve));
    await new Promise((resolve) => target.close(resolve));
  });

  it("يرفض الوكيل بلا رمز محلي (لا يمكن لProcess آخر استخدامه)", async () => {
    const proxy = createSsrfProxy({ validate: async (raw) => ({ url: raw, host: "127.0.0.1", addresses: ["127.0.0.1"] }) });
    proxy.listen(0, "127.0.0.1");
    await once(proxy, "listening");
    const res = await requestThroughProxy(proxy.address().port, "http://127.0.0.1:9/", null);
    // 407 لا 403: FFmpeg ينتظر هذا التحدي قبل أن يرسل رمز الوكيل
    expect(res.status).toBe(407);
    expect(res.challenge).toMatch(/^Basic /);
    await new Promise((resolve) => proxy.close(resolve));
  });

  it("الحارس الافتراضي يرفض عنواناً داخلياً قبل أي اتصال", async () => {
    await expect(assertSafeTarget("http://127.0.0.1:4010/")).rejects.toMatchObject({
      status: 400, expose: true,
    });
  });

  it("yt-dlp يتلقى --proxy الخاص بالوكيل المحلي المُتحقِّق", async () => {
    const { buildYtdlpArgs } = await import("../server/services/ytdlpService.js");
    const args = buildYtdlpArgs("job_test", { quality: "720p", format: "mp4" });
    const i = args.indexOf("--proxy");
    expect(i).toBeGreaterThan(-1);
    const url = new URL(args[i + 1]);
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.username).toBe("vutlo");
    expect(url.password.length).toBeGreaterThan(20);
  });
});
