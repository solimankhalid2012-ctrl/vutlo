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

function deny(sink, code = 403, text = "Forbidden") {
  if (!sink || sink.destroyed) return;
  if (typeof sink.writeHead === "function") {
    sink.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" });
    sink.end(text);
  } else {
    sink.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  }
}

/** فتح اتصال بالمضيف المُتحقَّق منه (أو بالوكيل الأعلى)، مع تثبيت IP. */
async function connectUpstream({ host, port, addresses }) {
  const up = upstream();
  if (up) {
    const upPort = Number(up.port) || (up.protocol === "https:" ? 443 : 80);
    const opts = { host: up.hostname, port: upPort, servername: up.hostname };
    const socket = up.protocol === "https:" ? tls.connect(opts) : net.connect(opts);
    await once(socket, up.protocol === "https:" ? "secureConnect" : "connect");
    socket.on("error", () => {});
    return { socket, viaProxy: true };
  }
  const pinned = addresses?.[0] || host;
  const socket = net.connect({ host: pinned, port, family: net.isIP(pinned) === 6 ? 6 : 4 });
  await once(socket, "connect");
  socket.on("error", () => {});
  return { socket, viaProxy: false };
}

/** CONNECT (HTTPS): نتحقّق ثم نثبّت الاتصال ونمرّر TLS كما هو. */
async function handleConnect(req, clientSocket, { validate }) {
  clientSocket.pause();
  try {
    const authority = String(req.url || "");
    if (!/^[^/\s]+:\d+$/.test(authority)) throw new SsrfError("عنوان CONNECT غير صالح");
    // إعادة التحقق من كل قفزة، لا من الرابط الأول فقط.
    const checked = await validate(`https://${authority}/`);
    const host = checked.host || authority.split(":")[0].replace(/^\[|\]$/g, "");
    const port = Number(authority.slice(authority.lastIndexOf(":") + 1)) || 443;
    const up = upstream();
    const { socket, viaProxy } = await connectUpstream({ host, port, addresses: checked.addresses });

    if (viaProxy) {
      const auth = authHeaders(up)["Proxy-Authorization"] || "";
      socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n${auth}\r\n\r\n`);
      const head = await new Promise((resolve, reject) => {
        let buf = "";
        const onData = (chunk) => {
          buf += chunk.toString("latin1");
          const end = buf.indexOf("\r\n\r\n");
          if (end === -1) return;
          socket.off("data", onData);
          if (/^HTTP\/1\.[01] 2\d\d/.test(buf)) resolve(buf.slice(end + 4));
          else reject(new SsrfError("رفض الوكيل الأعلى للاتصال"));
        };
        socket.once("error", reject);
        socket.on("data", onData);
      });
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head) clientSocket.write(head);
    } else {
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    }
    clientSocket.pipe(socket);
    socket.pipe(clientSocket);
    clientSocket.resume();
  } catch {
    deny(clientSocket);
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

    const opts = up
      ? {
          host: up.hostname,
          port: Number(up.port) || 80,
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
    const proxyReq = http.request(opts, (proxyRes) => {
      const out = { ...proxyRes.headers };
      delete out["connection"];
      delete out["keep-alive"];
      res.writeHead(proxyRes.statusCode || 502, out);
      proxyRes.pipe(res);
    });
    proxyReq.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(proxyReq);
  } catch {
    if (!res.headersSent) res.writeHead(403);
    res.end();
  }
}

/** إنشاء وكيل محلي. الدالة validate تُحقن في الاختبارات فقط. */
export function createSsrfProxy({ validate = assertSafeTarget } = {}) {
  const server = http.createServer((req, res) => {
    if (!authorized(req)) return deny(res);
    handleRequest(req, res, { validate });
  });
  server.on("connect", (req, clientSocket) => {
    if (!authorized(req)) return deny(clientSocket);
    handleConnect(req, clientSocket, { validate });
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
