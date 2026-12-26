// ─────────────────────────────────────────────
// npm run home — خادم مساعد على جهازك للمواقع التي تحجب الاستضافة (يوتيوب…)
//
// يشغّل نسخة محلية من الخادم على 127.0.0.1 فقط، ويتصل بالموقع من الداخل للخارج.
// يعمل ما دامت النافذة مفتوحة. Ctrl+C أو إغلاقها يوقفه، ويبقى الموقع شغّالاً.
// ─────────────────────────────────────────────
import "dotenv/config";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHelperKeys, publicKeyOf } from "../server/config/helperKey.js";
import { createAgent } from "../server/services/homeAgent.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEY_FILE = path.join(ROOT, ".vutlo-home.key");
const GATEWAY = (process.env.VUTLO_GATEWAY || "https://vutlo-api.onrender.com").replace(/\/+$/, "");
const log = (text) => console.log(`[${new Date().toLocaleTimeString("en-GB")}] ${text}`);

if (!fs.existsSync(KEY_FILE)) {
  const keys = createHelperKeys();
  fs.writeFileSync(KEY_FILE, keys.privatePem, { mode: 0o600 });
  log("أُنشئ مفتاح جديد لهذا الجهاز في .vutlo-home.key — لا تشاركه");
}
const privateKey = fs.readFileSync(KEY_FILE, "utf8");
if (process.argv.includes("--key")) {
  console.log(publicKeyOf(privateKey));
  process.exit(0);
}

// نافذتان معاً تتقاسمان الطلبات فتضيع مهام كل منهما عن الأخرى ⇒ واحدة فقط
await new Promise((resolve) => {
  const lock = net.createServer();
  lock.once("error", () => { log("الخادم المساعد يعمل بالفعل في نافذة أخرى"); process.exit(1); });
  lock.listen(Number(process.env.VUTLO_HOME_LOCK) || 47391, "127.0.0.1", resolve);
  lock.unref();
});

const port = await new Promise((resolve) => {
  const probe = net.createServer().listen(0, "127.0.0.1", () => { const { port: p } = probe.address(); probe.close(() => resolve(p)); });
});
const local = `http://127.0.0.1:${port}`;

let server = null;
let agent = null;
let stopping = false;
function startServer() {
  server = spawn(process.execPath, ["server/server.js"], {
    cwd: ROOT,
    stdio: ["ignore", "ignore", "inherit", "ipc"], // انقطاع ipc يُنهيه إن أُغلقت النافذة قسراً
    env: {
      ...process.env, VUTLO_HOME: "1", NODE_ENV: "development", HOST: "127.0.0.1", PORT: String(port), TRUST_PROXY: "0",
      DATABASE_URL: "", DESKTOP_SAVE: "0", RENDER: "", DOWNLOAD_DIR: path.join(ROOT, "downloads", "home"),
      TELEGRAM_BOT_TOKEN: "", WHATSAPP_VERIFY_TOKEN: "", ADMIN_EMAIL: "",
    },
  });
  server.on("exit", () => { if (!stopping) { log("توقف الخادم المحلي — إعادة تشغيله"); setTimeout(startServer, 3000); } });
}
function stop() {
  if (stopping) return;
  stopping = true;
  agent?.stop();
  server?.kill();
  setTimeout(() => process.exit(0), 1500);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);

startServer();
for (let i = 0; i < 240; i += 1) {
  if (await fetch(`${local}/api/health`).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 250));
}
agent = createAgent({ gateway: GATEWAY, local, privateKey, log });
log(`أتصل بـ${GATEWAY} — قد يستغرق دقيقة إن كان الموقع نائماً…`);
agent.start();
const state = await agent.check();
if (state === "connected") {
  log("✔ متصل: يوتيوب يعمل الآن على الموقع. أبقِ هذه النافذة مفتوحة.");
} else if (state === "rejected") {
  log("✖ الموقع رفض مفتاح هذا الجهاز. المفتاح العام المطلوب نشره:");
  console.log(publicKeyOf(privateKey));
} else {
  log("✖ لم أصل إلى الموقع — تحقق من الإنترنت. أحاول تلقائياً ما دامت النافذة مفتوحة.");
}
log("للإيقاف: Ctrl+C");
