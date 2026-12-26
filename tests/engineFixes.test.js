/** محرك التحميل والوكيل والخدمات المساندة — كل اختبار هنا يحرس خللاً أُثبت فعلاً. */
import { describe, it, expect, afterAll, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vutlo-engine-"));
process.env.DOWNLOAD_DIR = TMP;
process.env.YTDLP_BIN = path.join(TMP, "missing-yt-dlp");

const { buildYtdlpArgs, parseProgress, isYouTubeUrl, queueDownload, queueDepth, publicJob } = await import("../server/services/ytdlpService.js");
const { pickMediaFile } = await import("../server/services/jobFiles.js");
const { createSsrfProxy, getSsrfProxyUrl, closeSsrfProxy } = await import("../server/config/ssrfProxy.js");
const { isBlockedIPv4, isBlockedIPv6, SsrfError } = await import("../server/config/ssrfGuard.js");
const { desktopSaveAllowed, jobIdFromFileName } = await import("../server/services/desktopSave.js");
const { whatsappSignatureOk } = await import("../server/config/webhooks.js");
const { publicUrl } = await import("../server/config/publicUrl.js");
const store = await import("../server/services/uploadStore.js");

afterAll(async () => {
  await closeSsrfProxy();
  fs.rmSync(TMP, { recursive: true, force: true });
});

const after = (args, flag) => args[args.indexOf(flag) + 1];

describe("اختيار ملف المهمة", () => {
  it("الفيديو لا ملف الترجمة ولا الجزئي", () => {
    const names = ["job_x.zh.vtt", "job_x.ar.vtt", "job_x.mp4", "job_x.mp4.part", "job_x.f137.mp4", "job_xy.mp4"];
    expect(pickMediaFile(names, "job_x", "mp4")).toBe("job_x.mp4");
  });
  it("يفضّل الصيغة المطلوبة ويقبل المتاح إن غابت", () => {
    expect(pickMediaFile(["job_x.webm", "job_x.mp3"], "job_x", "mp3")).toBe("job_x.mp3");
    expect(pickMediaFile(["job_x.mkv"], "job_x", "mp4")).toBe("job_x.mkv");
    expect(pickMediaFile(["job_x.mp4"], "job_x", "gif")).toBe("job_x.mp4");
    expect(pickMediaFile(["job_x.en.vtt", "job_x.mp4.part"], "job_x", "mp4")).toBeNull();
  });
});

describe("قراءة التقدّم", () => {
  it("تفهم صيغة aria2c (كان الشريط يبقى عند 0%)", () => {
    const job = { progress: 0 };
    expect(parseProgress(job, "[#f01da2 4.0MiB/12MiB(33%) CN:8 DL:4.5MiB ETA:1m5s]")).toBe(true);
    expect(job.progress).toBe(33);
    expect(job.progressInfo).toMatchObject({ size: "12MiB", speed: "4.5MiB/s", eta: "1m5s" });
  });
  it("لا تقصّ ETA بالساعات", () => {
    const job = { progress: 0 };
    parseProgress(job, "[download]   1.0% of 9.00GiB at 1.00MiB/s ETA 02:31:07");
    expect(job.progressInfo.eta).toBe("02:31:07");
  });
});

describe("وسائط yt-dlp", () => {
  it("الترجمة: لغات محدودة، تُحذف ملفاتها، وفشل لغة لا يُسقط التحميل", () => {
    const args = buildYtdlpArgs("j", { subs: true });
    expect(after(args, "--sub-langs")).not.toBe("all");
    expect(after(args, "--sub-langs")).toContain("-live_chat");
    expect(after(args, "--compat-options")).toBe("no-keep-subs");
    expect(args).toContain("--ignore-errors");
  });
  it("كلمة سر غير نصية أو بمحارف تحكم مرفوضة، ولا تُحجز لها خانة", async () => {
    for (const password of ["a\u0000b", { a: 1 }, ["x"], "x".repeat(300), "a\nb"]) {
      await expect(queueDownload("http://1.1.1.1:1/x", { password })).rejects.toMatchObject({ status: 400, expose: true });
    }
    expect(queueDepth()).toMatchObject({ active: 0, waiting: 0 });
  });
  it("عملاء يوتيوب البديلة ليوتيوب وحده", () => {
    for (const u of ["https://youtu.be/a", "https://m.youtube.com/watch?v=a"]) expect(isYouTubeUrl(u), u).toBe(true);
    for (const u of ["https://vimeo.com/1", "https://notyoutube.com/a", "https://youtube.com.evil.io/a", "x"]) expect(isYouTubeUrl(u), u).toBe(false);
  });
  it("السجل العام بلا مؤقّتات ولا مالك", () => {
    const deadline = setTimeout(() => {}, 1000);
    expect(publicJob({ jobId: "j", deadline, userId: "u", child: {} })).toEqual({ jobId: "j" });
    clearTimeout(deadline);
  });
});

describe("حارس SSRF", () => {
  it("يغطي 100.64.0.0/10 كاملاً (كان /16 فقط) وfec0::/10", () => {
    for (const ip of ["100.64.0.1", "100.100.100.200", "100.127.255.254"]) expect(isBlockedIPv4(ip), ip).toBe(true);
    for (const ip of ["100.63.255.255", "100.128.0.1", "8.8.8.8"]) expect(isBlockedIPv4(ip), ip).toBe(false);
    expect(isBlockedIPv6("fec0::1")).toBe(true);
  });
});

describe("الوكيل المحلي", () => {
  const listen = async (server) => { server.listen(0, "127.0.0.1"); await once(server, "listening"); return server.address().port; };
  const authHeader = async () => {
    const u = new URL(await getSsrfProxyUrl());
    return `Basic ${Buffer.from(`${u.username}:${u.password}`).toString("base64")}`;
  };
  const connect = async (port, target) => {
    const req = http.request({ host: "127.0.0.1", port, method: "CONNECT", path: target, headers: { "Proxy-Authorization": await authHeader() } });
    req.end();
    const [res, socket, head] = await once(req, "connect");
    socket.on("error", () => {});
    // بايتات وصلت مع رد CONNECT نفسه يسلّمها Node في head لا في حدث data
    const firstBytes = async () => (head.length ? head : (await once(socket, "data"))[0]);
    return { status: res.statusCode, socket, firstBytes };
  };
  const validate = (addresses) => async (url) => ({ url, host: "example.com", addresses });

  it("وكيل المشغّل يستلم ترويسة مصادقة صحيحة بلا بايتات زائدة قبل TLS", async () => {
    const chunks = [];
    const upstream = net.createServer((s) => {
      s.on("error", () => {});
      s.on("data", (d) => { chunks.push(d); if (chunks.length === 1) s.write(Buffer.concat([Buffer.from("HTTP/1.1 200 OK\r\n\r\n"), Buffer.from([0xff, 0x80, 0x00])])); });
    });
    vi.stubEnv("YTDLP_PROXY", `http://user:pw@127.0.0.1:${await listen(upstream)}`);
    const proxy = createSsrfProxy({ validate: validate(["93.184.216.34"]) });
    try {
      const { status, socket, firstBytes } = await connect(await listen(proxy), "example.com:443");
      expect(status).toBe(200);
      expect([...await firstBytes()]).toEqual([0xff, 0x80, 0x00]); // البايتات الثنائية تصل كما هي
      expect(chunks[0].toString()).toBe("CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\nProxy-Authorization: Basic dXNlcjpwdw==\r\n\r\n");
      socket.write("hello");
      await vi.waitFor(() => expect(Buffer.concat(chunks.slice(1)).toString()).toBe("hello"));
      socket.destroy();
    } finally {
      vi.unstubAllEnvs();
      proxy.close(); upstream.close();
    }
  });

  it("ينتقل إلى العنوان التالي إن تعذّر الأول، ويميّز المنع (403) من تعذّر الاتصال (502)", async () => {
    const target = net.createServer((s) => { s.on("error", () => {}); s.end("ok"); });
    const targetPort = await listen(target);
    const dead = net.createServer(); const deadPort = await listen(dead); await new Promise((r) => dead.close(r));
    const proxy = createSsrfProxy({ validate: async (url) => {
      if (url.includes("blocked")) throw new SsrfError("no");
      return { url, host: "x", addresses: url.includes("two") ? ["127.0.0.2", "127.0.0.1"] : ["127.0.0.1"] };
    } });
    const port = await listen(proxy);
    try {
      const ok = await connect(port, `two:${targetPort}`);
      expect(ok.status).toBe(200); ok.socket.destroy();
      expect((await connect(port, `down:${deadPort}`)).status).toBe(502);
      expect((await connect(port, "blocked:443")).status).toBe(403);
    } finally { proxy.close(); target.close(); }
  }, 20_000); // Windows يعيد محاولة المنفذ المغلق ~2s قبل إعلان الرفض

  it("قطع العميل المفاجئ لا يرمي خطأً غير ملتقط ويغلق الطرف الآخر", async () => {
    let remote;
    const target = net.createServer((s) => { remote = s; s.on("error", () => {}); s.write("x"); });
    const targetPort = await listen(target);
    const proxy = createSsrfProxy({ validate: validate(["127.0.0.1"]) });
    const uncaught = vi.fn();
    process.on("uncaughtException", uncaught);
    try {
      const { socket, firstBytes } = await connect(await listen(proxy), `example.com:${targetPort}`);
      await firstBytes();
      const closed = once(remote, "close");
      socket.resetAndDestroy();
      await closed;
      expect(uncaught).not.toHaveBeenCalled();
    } finally { process.off("uncaughtException", uncaught); proxy.close(); target.close(); }
  });
});

describe("الحفظ على سطح المكتب", () => {
  it("محلي فقط: لا على استضافة ولا لزائر من جهاز آخر", () => {
    expect(desktopSaveAllowed("127.0.0.1", {})).toBe(true);
    expect(desktopSaveAllowed("::ffff:127.0.0.1", {})).toBe(true);
    expect(desktopSaveAllowed("192.168.1.9", {})).toBe(false);
    expect(desktopSaveAllowed("127.0.0.1", { NODE_ENV: "production" })).toBe(false);
    expect(desktopSaveAllowed("127.0.0.1", { NODE_ENV: "production", DESKTOP_SAVE: "1" })).toBe(true);
    expect(desktopSaveAllowed("127.0.0.1", { DESKTOP_SAVE: "0" })).toBe(false);
  });
  it("يتعرّف على أسماء ملفات GIF الفعلية", () => {
    expect(jobIdFromFileName("job_abc_def_480_12.gif")).toBe("job_abc_def");
    expect(jobIdFromFileName("job_abc_def_s30_d9_480_12_0.5x.gif")).toBe("job_abc_def");
  });
});

describe("البوتات", () => {
  it("توقيع Meta: يقبل الصحيح ويرفض المعدَّل والغائب وبلا سر", () => {
    const body = Buffer.from('{"a":1}');
    const sig = `sha256=${crypto.createHmac("sha256", "s3cret").update(body).digest("hex")}`;
    expect(whatsappSignatureOk(body, sig, "s3cret")).toBe(true);
    expect(whatsappSignatureOk(Buffer.from('{"a":2}'), sig, "s3cret")).toBe(false);
    expect(whatsappSignatureOk(body, undefined, "s3cret")).toBe(false);
    expect(whatsappSignatureOk(body, sig, "")).toBe(false);
  });
  it("روابط الملفات في الرسائل مطلقة", () => {
    expect(publicUrl("/files/a.mp4", { CLIENT_URL: "https://a.example, https://b.example" })).toBe("https://a.example/files/a.mp4");
    expect(publicUrl("/files/a.mp4", { PUBLIC_URL: "https://p.example/", VITE_SITE_URL: "https://v.example" })).toBe("https://p.example/files/a.mp4");
  });
});

describe("بقايا الرفع", () => {
  const age = (file, ms) => { const d = new Date(Date.now() - ms); fs.utimesSync(file, d, d); };
  it("يحذف اليتيم القديم ولا يمسّ الحديث ولا الملف المملوك", () => {
    store.ensureUploadDir();
    const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(600, 65)]);
    const kept = store.saveUpload({ name: "k.png", bytes: png });
    const at = (n) => path.join(store.UPLOAD_DIR, n);
    age(at(kept.file), 5 * 3600_000);
    for (const n of [".gifsrc_x_1.gif", ".gifpalette_1.png", "orphan1234.mp4", "fresh12345.mp4"]) fs.writeFileSync(at(n), "x");
    for (const n of [".gifsrc_x_1.gif", ".gifpalette_1.png", "orphan1234.mp4"]) age(at(n), 2 * 3600_000);
    expect(store.pruneExpiredUploads().removed).toBe(3);
    expect(fs.existsSync(at("fresh12345.mp4"))).toBe(true);
    expect(store.getUpload(kept.id)).toBeTruthy();
  });
  it("اسم بمحارف خاصة أو Unicode مكسور لا يكسر الترويسة", () => {
    const h = store.serveHeaders({ ext: "png", name: "it's (1)*\ud83d.png", scan: { detected: { mime: "image/png" } } });
    expect(h["Content-Disposition"]).toContain("filename*=UTF-8''it%27s%20%281%29%2A_.png");
  });
});
