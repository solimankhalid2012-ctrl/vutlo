/** خادم نائم: الوسيط يردّ 502 بلا JSON ⇒ ننتظر ونعيد. ردّ خادمنا نفسه لا يُعاد. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchVideoInfo, scheduleDownload } from "../src/services/api.js";

const reply = (status, body) => ({ ok: status < 400, status, text: async () => body });
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("استيقاظ الخادم", () => {
  it("502 ثم نجاح ⇒ المستخدم يرى النتيجة لا الخطأ", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(502, "<html>")).mockResolvedValueOnce(reply(504, "")).mockResolvedValue(reply(200, '{"title":"ok"}'));
    vi.stubGlobal("fetch", fetch);
    const pending = fetchVideoInfo("https://e.com/v");
    await vi.runAllTimersAsync();
    expect(await pending).toEqual({ title: "ok" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("503 من خادمنا (الطابور ممتلئ) يظهر فوراً", async () => {
    const fetch = vi.fn(async () => reply(503, '{"error":"مشغول"}'));
    vi.stubGlobal("fetch", fetch);
    await expect(fetchVideoInfo("https://e.com/v")).rejects.toMatchObject({ message: "مشغول", status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("إعادة محاولة الجدولة بالمفتاح نفسه فلا تتكرر", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(502, "")).mockResolvedValue(reply(200, "{}"));
    vi.stubGlobal("fetch", fetch);
    const pending = scheduleDownload({ url: "x" });
    await vi.runAllTimersAsync();
    await pending;
    const keys = fetch.mock.calls.map(([, o]) => o.headers["Idempotency-Key"]);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });
});
