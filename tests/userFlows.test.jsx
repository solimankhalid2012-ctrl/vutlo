/**
 * مسارات المستخدم التي كانت تنتهي بلا نتيجة: قائمة تشغيل وجدولة بلا رابط ملف،
 * خطأ رفع فارغ، ومعاينة رابط قديم فوق رابط جديد.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

const api = vi.hoisted(() => ({
  fetchPlaylist: vi.fn(), startDownload: vi.fn(), getJob: vi.fn(), cancelJob: vi.fn(async () => ({})),
  getSchedules: vi.fn(), scheduleDownload: vi.fn(), cancelSchedule: vi.fn(), fetchVideoInfo: vi.fn(),
  fileUrl: (p) => p,
}));
vi.mock("../src/services/api.js", () => api);
const uploads = vi.hoisted(() => ({ uploadFile: vi.fn() }));
vi.mock("../src/services/uploadApi.js", async (original) => ({ ...(await original()), ...uploads }));

import PlaylistDownloader from "../src/components/downloader/PlaylistDownloader.jsx";
import ScheduleBox from "../src/components/downloader/ScheduleBox.jsx";
import Uploader from "../src/components/lab/Uploader.jsx";
import YoutubeNotice from "../src/components/downloader/YoutubeNotice.jsx";
import CanonicalTags from "../src/components/common/CanonicalTags.jsx";
import { useDownload } from "../src/hooks/useDownload.js";
import { useAdvOptions, setAdvOptions } from "../src/hooks/useAdvOptions.js";
import { LangProvider } from "../src/context/LangContext.jsx";

let host, root;
const render = (node) => act(async () => {
  root.render(<HelmetProvider><MemoryRouter><LangProvider>{node}</LangProvider></MemoryRouter></HelmetProvider>);
});
const type = (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const button = (text) => [...host.querySelectorAll("button")].find((b) => b.textContent.includes(text));
const click = (el) => act(async () => { el.click(); });
const until = (check, timeout = 6000) => vi.waitFor(async () => {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  check();
}, { timeout, interval: 30 });

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.setItem("vv-lang", "en");
  document.documentElement.lang = "en";
  Object.values(api).forEach((f) => f.mockReset?.());
  api.cancelJob.mockResolvedValue({});
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

describe("قائمة التشغيل", () => {
  const open = async (entries) => {
    api.fetchPlaylist.mockResolvedValue({ title: "Mix", count: entries.length, entries });
    await render(<PlaylistDownloader />);
    await type(host.querySelector('input[dir="ltr"]'), "https://youtube.com/playlist?list=1");
    await click(button("Analyze"));
  };

  it("كل عنصر مكتمل يعطي رابط حفظ، وفشل عنصر لا يوقف البقية", async () => {
    await open([{ id: "a", title: "A", url: "https://e.com/a" }, { id: "b", title: "B", url: "https://e.com/b" }]);
    api.startDownload.mockResolvedValueOnce({ jobId: "j1" }).mockResolvedValueOnce({ jobId: "j2" });
    api.getJob.mockImplementation(async (id) => (id === "j1"
      ? { jobId: id, status: "error", error: "Private video" }
      : { jobId: id, status: "done", progress: 100, fileUrl: "/files/j2.mp4", fileName: "j2.mp4" }));
    await click(button("Download now"));
    await until(() => expect(host.querySelector('a[href="/files/j2.mp4"]')?.textContent).toBe("Save file"));
    expect(host.querySelector('[title="Private video"]').textContent).toBe("Failed");
  });

  it("خطأ شبكة عابر لا يُعلن فشل العنصر", async () => {
    await open([{ id: "a", title: "A", url: "https://e.com/a" }]);
    api.startDownload.mockResolvedValue({ jobId: "j1" });
    api.getJob.mockRejectedValueOnce(Object.assign(new Error("net"), { status: 0 }))
      .mockResolvedValue({ jobId: "j1", status: "done", progress: 100, fileUrl: "/files/j1.mp4" });
    await click(button("Download now"));
    await until(() => expect(host.querySelector('a[href="/files/j1.mp4"]')).toBeTruthy(), 9000);
  });

  it("زر الإيقاف يلغي المهمة على الخادم ولا يبدأ التالي", async () => {
    await open([{ id: "a", title: "A", url: "https://e.com/a" }, { id: "b", title: "B", url: "https://e.com/b" }]);
    api.startDownload.mockResolvedValue({ jobId: "j1" });
    api.getJob.mockResolvedValue({ jobId: "j1", status: "downloading", progress: 5 });
    await click(button("Download now"));
    await until(() => expect(host.textContent).toContain("5%"));
    await click(button("Stop"));
    await until(() => expect(button("Download now")).toBeTruthy());
    expect(api.cancelJob).toHaveBeenCalledWith("j1");
    expect(api.startDownload).toHaveBeenCalledTimes(1);
  });
});

describe("الجدولة", () => {
  const row = (patch) => ({ id: "s1", url: "https://e.com/v", runAt: "2026-12-26T10:00:00.000Z", status: "pending", jobId: null, ...patch });

  it("تتابع المهمة حتى رابط الملف", async () => {
    api.getSchedules.mockResolvedValue([row({ status: "done", jobId: "j9" })]);
    api.getJob.mockResolvedValue({ jobId: "j9", status: "done", fileUrl: "/files/j9.mp4" });
    await render(<ScheduleBox />);
    await until(() => expect(host.querySelector('a[href="/files/j9.mp4"]')).toBeTruthy());
    expect(host.textContent).toContain("Ready");
  });

  it("الحالة بلغة الواجهة لا بكلمة تقنية", async () => {
    api.getSchedules.mockResolvedValue([row()]);
    await render(<ScheduleBox />);
    await until(() => expect(host.querySelector(".chip").textContent).toBe("Waiting"));
  });
});

describe("الرفع", () => {
  it("سبب الرفض يظهر للمستخدم (كان مربعاً أحمر فارغاً)", async () => {
    uploads.uploadFile.mockRejectedValue(Object.assign(new Error("Extension .exe is not allowed"), { status: 415 }));
    await render(<Uploader />);
    const input = host.querySelector('[data-testid="upload-input"]');
    Object.defineProperty(input, "files", { value: [new File(["x"], "a.exe")] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await until(() => expect(host.querySelector('[data-testid="upload-error"]').textContent).toContain("Extension .exe is not allowed"));
  });

  it("كود التضمين للفيديو وسم <video> لا <img>", async () => {
    uploads.uploadFile.mockResolvedValue({ id: "v", url: "/u/v", name: 'a "b".mp4', mime: "video/mp4", mode: "inline", size: 10 });
    await render(<Uploader />);
    const input = host.querySelector('[data-testid="upload-input"]');
    Object.defineProperty(input, "files", { value: [new File(["x"], "a.mp4")] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await until(() => expect(host.textContent).toContain("<video src="));
    expect(host.textContent).not.toContain("<img src=");
  });
});

describe("useDownload", () => {
  let hook;
  const Probe = () => { hook = useDownload(); return null; };
  const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

  it("نتيجة رابط قديم لا تظهر بعد تغيير الرابط", async () => {
    const slow = deferred();
    api.fetchVideoInfo.mockReturnValue(slow.promise);
    await render(<Probe />);
    await act(async () => { hook.fetchInfo("https://e.com/old"); });
    await act(async () => { hook.reset(); });
    await act(async () => { slow.resolve({ title: "OLD" }); });
    expect(hook.status).toBe("idle");
    expect(hook.info).toBeNull();
  });

  it("الإلغاء قبل وصول المعرّف يوقف المهمة على الخادم", async () => {
    const slow = deferred();
    api.startDownload.mockReturnValue(slow.promise);
    await render(<Probe />);
    await act(async () => { hook.download("https://e.com/v"); });
    await act(async () => { await hook.cancel(); });
    await act(async () => { slow.resolve({ jobId: "late" }); });
    expect(api.cancelJob).toHaveBeenCalledWith("late");
    expect(hook.status).toBe("error");
  });
});

describe("تنبيه يوتيوب", () => {
  const notice = () => host.querySelector('[data-testid="youtube-notice"]');
  const health = (home) => vi.stubGlobal("fetch", vi.fn(async () => ({ text: async () => JSON.stringify({ ok: true, home }) })));
  afterEach(() => vi.unstubAllGlobals());

  it("يظهر بالسبب حين لا يعمل يوتيوب", async () => {
    health(false);
    await render(<YoutubeNotice />);
    await until(() => expect(notice()?.textContent).toContain("YouTube blocks the servers"));
  });

  it("يختفي وحده حين يتصل الخادم المساعد", async () => {
    health(true);
    await render(<YoutubeNotice />);
    await act(async () => { await new Promise((r) => setTimeout(r, 2800)); });
    expect(notice()).toBeNull();
  });

  it("خادم نائم لا يؤخر التنبيه", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    await render(<YoutubeNotice />);
    expect(notice()).toBeNull();
    await until(() => expect(notice()).toBeTruthy());
  });
});

describe("الخيارات والوسوم", () => {
  it("شارة «حُفظ» تختفي بعد لحظات", async () => {
    let state;
    const Probe = () => { state = useAdvOptions(); return null; };
    await render(<Probe />);
    await act(async () => { setAdvOptions({ threads: 4 }); });
    expect(state.saved).toBe(true);
    await until(() => expect(state.saved).toBe(false));
  });

  it("canonical لكل صفحة، وnoindex للصفحات الخاصة فقط", async () => {
    const head = (sel, attr) => document.head.querySelector(sel)?.getAttribute(attr);
    await render(<CanonicalTags pathname="/blog/formats/" />);
    await until(() => expect(head('link[rel="canonical"]', "href")).toMatch(/^https:\/\/[^/]+\/blog\/formats$/));
    expect(head('meta[name="robots"]', "content")).toBeUndefined();
    await render(<CanonicalTags pathname="/admin/login" />);
    await until(() => expect(head('meta[name="robots"]', "content")).toBe("noindex"));
  });
});
