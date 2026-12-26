// ─────────────────────────────────────────────
// config/ssrfProxy.js — وكيل محلي مُتحقِّق لكل طلبات yt-dlp
//
// لماذا؟ فحص assertUrl يتم مرة واحدة قبل تشغيل yt-dlp، لكن yt-dlp يتبع
// عمليات إعادة توجيه (302) ويحلّ DNS من جديد أثناء التنفيذ. لذلك قد ينتقل
// الطلب إلى 127.0.0.1 أو 169.254.169.254 بعد أن كان الرابط الأصلي آمناً.
//
// الحل: yt-dlp لا يتصل بالإنترنت مباشرة؛ يتصل بهذا الوكيل على loopback فقط.
// الوكيل يُعيد assertSafeTarget لكل CONNECT / طلب HTTP، ثم يثبّت الاتصال
// على IP الذي تحقّق منه (لا يدع DNS يُحلّ مرة أخرى) ⇒ يمنع 302 الداخلي
// وDNS rebinding. وكيل المشغّل (YTDLP_PROXY) إن وُجد يُستخدم كمرحلة عليا
// بعد التحقق المحلي، فلا تُفقد ميزة تجاوز حظر مزوّد الاستضافة.
// ─────────────────────────────────────────────
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import crypto from "node:crypto";
import { once } from "node:events";
import { assertSafeTarget, SsrfError } from "./ssrfGuard.js";

const LOCAL_HOST = "127.0.0.1";
const TOKEN = crypto.randomBytes(24).toString("base64url");
const EXPECTED_AUTH = `Basic ${Buffer.from(`vutlo:${TOKEN}`).toString("base64")}`;

/** وكيل المشغّل الاختياري — يُقرأ من البيئة دون طباعته في أي سجل. */
function upstream() {
  const raw = String(process.env.YTDLP_PROXY || "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol) || !u.hostname) return null;
    return u;
  } catch {
    return null;
  }
}

function authHeaders(url) {
  if (!url?.username && !url?.password) return {};
  const user = decodeURIComponent(url.username || "");
  const pass = decodeURIComponent(url.password || "");
  return { "Proxy-Authorization": `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}` };
}

/** مقارنة ثابتة الزمن لرمز الوكيل المحلي (يمنع استخدامه من Process آخر). */
function authorized(req) {
  const got = String(req.headers["proxy-authorization"] || "");
  const a = Buffer.from(got);
  const b = Buffer.from(EXPECTED_AUTH);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function deny(sink, code = 403, text = "Forbidden", headers = {}) {
  if (!sink || sink.destroyed) return;
  if (typeof sink.writeHead === "function") {
    sink.writeHead(code, { "Content-Type": "text/plain; charset=utf-8", ...headers });
    sink.end(text);
  } else {
    const extra = Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`).join("");
    sink.end(`HTTP/1.1 ${code} ${text}\r\n${extra}Connection: close\r\nContent-Length: 0\r\n\r\n`);
  }
}

/** طلب بلا رمز: 407 لا 403. FFmpeg (القص والبث المباشر) لا يرسل كلمة مرور
 *  الوكيل إلا بعد هذا التحدي، فكان كل قصّ لرابط https يفشل. */
const challenge = (sink) => deny(sink, 407, "Proxy Authentication Required", { "Proxy-Authenticate": 'Basic realm="vutlo"' });

const CONNECT_TIMEOUT_MS = 10_000;

/** ينتظر جاهزية المقبس بمهلة، ويُبقي معالج خطأ دائماً (خطأ بلا مستمع يُسقط العملية). */
async function ready(socket, event) {
  socket.on("error", () => {});
  const timer = setTimeout(() => socket.destroy(new Error("connect timeout")), CONNECT_TIMEOUT_MS);
  try {
    await once(socket, event);
    return socket;
  } catch (e) {
    socket.destroy();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** فتح اتصال بالمضيف المُتحقَّق منه (أو بالوكيل الأعلى)، مع تثبيت IP. */
async function connectUpstream({ host, port, addresses }) {
  const up = upstream();
  if (up) {
    const secure = up.protocol === "https:";
    const opts = { host: up.hostname, port: Number(up.port) || (secure ? 443 : 80), servername: up.hostname };
    const socket = await ready(secure ? tls.connect(opts) : net.connect(opts), secure ? "secureConnect" : "connect");
    return { socket, viaProxy: true };
  }
  // نجرّب كل العناوين المُتحقَّق منها: أولها قد يكون IPv6 على خادم بلا مسار IPv6.
  let lastError;
  for (const address of addresses?.length ? addresses : [host]) {
    try {
      return { socket: await ready(net.connect({ host: address, port }), "connect"), viaProxy: false };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

/** ربط المقبسين: موت أحدهما يُنهي الآخر، وإلا بقي yt-dlp ينتظر نفقاً ميتاً. */
function tunnel(a, b) {
  for (const [from, to] of [[a, b], [b, a]]) {
    from.on("error", () => to.destroy());
    from.on("close", () => to.destroy());
    from.pipe(to);
  }
  a.resume();
}

/** يطلب نفقاً من الوكيل الأعلى ويعيد أي بايتات وصلت بعد ترويسة الرد. */
function openProxyTunnel(socket, authority, up) {
  const auth = authHeaders(up)["Proxy-Authorization"];
  const lines = [`CONNECT ${authority} HTTP/1.1`, `Host: ${authority}`, ...(auth ? [`Proxy-Authorization: ${auth}`] : [])];
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    const fail = (message) => { socket.destroy(); reject(new Error(message)); };
    const timer = setTimeout(() => fail("upstream proxy timeout"), CONNECT_TIMEOUT_MS);
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const end = buf.indexOf("\r\n\r\n");
      if (end === -1) {
        if (buf.length > 16_384) { clearTimeout(timer); fail("upstream proxy header too large"); }
        return;
      }
      clearTimeout(timer);
      socket.off("data", onData);
      socket.pause();
      if (/^HTTP\/1\.[01] 2\d\d/.test(buf.toString("latin1", 0, end))) resolve(buf.subarray(end + 4));
      else fail("upstream proxy refused");
    };
    socket.once("close", () => { clearTimeout(timer); reject(new Error("upstream proxy closed")); });
    socket.on("data", onData);
    socket.write(`${lines.join("\r\n")}\r\n\r\n`);
  });
}

/** 403 لما يمنعه الحارس فقط؛ تعذّر الاتصال 502 — وإلا فسّره yt-dlp كحجب من الموقع. */
const failureCode = (e) => (e instanceof SsrfError ? [403, "Forbidden"] : [502, "Bad Gateway"]);

/** CONNECT (HTTPS): نتحقّق ثم نثبّت الاتصال ونمرّر TLS كما هو. */
async function handleConnect(req, clientSocket, head, { validate }) {
  // بعد CONNECT يسلّمنا http المقبس بلا معالج خطأ: قطع yt-dlp للاتصال (إلغاء
  // مهمة مثلاً) كان يرمي uncaughtException في الخادم كله.
  clientSocket.on("error", () => {});
  clientSocket.pause();
  try {
    const authority = String(req.url || "");
    if (!/^[^/\s]+:\d+$/.test(authority)) throw new SsrfError("عنوان CONNECT غير صالح");
    // إعادة التحقق من كل قفزة، لا من الرابط الأول فقط.
    const checked = await validate(`https://${authority}/`);
    const host = checked.host || authority.split(":")[0].replace(/^\[|\]$/g, "");
    const port = Number(authority.slice(authority.lastIndexOf(":") + 1)) || 443;
    const { socket, viaProxy } = await connectUpstream({ host, port, addresses: checked.addresses });
    const early = viaProxy ? await openProxyTunnel(socket, authority, upstream()) : null;
    if (clientSocket.destroyed) { socket.destroy(); return; }
    clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    if (early?.length) clientSocket.write(early);
    if (head?.length) socket.write(head);
    tunnel(clientSocket, socket);
  } catch (e) {
    deny(clientSocket, ...failureCode(e));
  }
}

/** طلب HTTP عادي (absolute-form): نتحقّق ثم نُعيد توجيهه إلى IP مُثبّت. */
async function handleRequest(req, res, { validate }) {
  try {
    const target = new URL(req.url || "");
    // HTTPS يصل دائماً عبر CONNECT؛ absolute-form https يُرفض بدل التخمين.
    if (target.protocol !== "http:") throw new SsrfError("طلب HTTPS غير مدعوم بلا CONNECT");
    const checked = await validate(target.href); // كل طلب على حدة ⇒ يمنع 302
    const pinned = checked.addresses?.[0] || checked.host || target.hostname;
    const up = upstream();
    const headers = { ...req.headers };
    delete headers["proxy-authorization"];      // رمز الوكيل المحلي لا يخرج أبداً
    delete headers["proxy-connection"];
    delete headers["connection"];
    delete headers["keep-alive"];
    Object.assign(headers, authHeaders(up));    // كوكيل المشغّل إن وُجد

    const secureProxy = up?.protocol === "https:";
    const opts = up
      ? {
          host: up.hostname,
          port: Number(up.port) || (secureProxy ? 443 : 80),
          method: req.method,
          path: target.href,
          headers,
          agent: false,
        }
      : {
          host: pinned,
          port: Number(target.port) || 80,
          method: req.method,
          path: `${target.pathname}${target.search}`,
          headers,
          family: net.isIP(pinned) === 6 ? 6 : 4,
          agent: false,
        };
    const proxyReq = (secureProxy ? https : http).request(opts, (proxyRes) => {
      const out = { ...proxyRes.headers };
      delete out["connection"];
      delete out["keep-alive"];
      res.writeHead(proxyRes.statusCode || 502, out);
      // انقطاع المصدر وسط الملف: إنهاء عادي هنا يجعل الملف المبتور يبدو كاملاً
      proxyRes.on("error", () => res.destroy());
      proxyRes.pipe(res);
    });
    proxyReq.on("error", () => {
      if (res.headersSent) { res.destroy(); return; }
      res.writeHead(502);
      res.end();
    });
    res.on("close", () => proxyReq.destroy()); // yt-dlp قطع ⇒ لا نكمل السحب
    req.pipe(proxyReq);
  } catch (e) {
    if (!res.headersSent) res.writeHead(failureCode(e)[0]);
    res.end();
  }
}

/** إنشاء وكيل محلي. الدالة validate تُحقن في الاختبارات فقط. */
export function createSsrfProxy({ validate = assertSafeTarget } = {}) {
  const server = http.createServer((req, res) => {
    if (!authorized(req)) return challenge(res);
    handleRequest(req, res, { validate });
  });
  server.on("connect", (req, clientSocket, head) => {
    if (!authorized(req)) {
      clientSocket.on("error", () => {});
      return challenge(clientSocket);
    }
    handleConnect(req, clientSocket, head, { validate });
  });
  return server;
}

let proxyPromise = null;

/** يُبدأ مرة واحدة ويُعاد الرابط السري للوكيل. يفشل مغلقاً عند أي مشكلة. */
export function getSsrfProxyUrl() {
  if (!proxyPromise) {
    proxyPromise = new Promise((resolve, reject) => {
      const server = createSsrfProxy();
      server.once("error", reject);
      server.listen(0, LOCAL_HOST, () => {
        const { port } = server.address();
        // لا يُبقي العملية حيّة وحده؛ الخادم الرئيسي/مهمة yt-dlp تُبقيه.
        server.unref();
        resolve({ url: `http://vutlo:${TOKEN}@${LOCAL_HOST}:${port}`, server });
      });
    });
  }
  return proxyPromise.then((x) => x.url);
}

/** للاختبارات فقط: يغلق الوكيل المحلي ويعيد تهيئة الحالة. */
export async function closeSsrfProxy() {
  if (!proxyPromise) return;
  try {
    const { server } = await proxyPromise;
    await new Promise((resolve) => server.close(resolve));
  } catch { /* لا شيء لتنظيفه */ }
  proxyPromise = null;
}
