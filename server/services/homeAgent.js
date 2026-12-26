// ─────────────────────────────────────────────
// services/homeAgent.js — جهة جهاز المالك من الربط (scripts/home-helper.mjs)
// يسحب طلباً من الموقع، ينفّذه على خادم محلي في 127.0.0.1، ويرسل الرد على دفعات.
// ─────────────────────────────────────────────
import { signHelperRequest } from "../config/helperKey.js";
import { safeJson } from "../config/safeJson.js";

/** مسارات التنزيل فقط: حتى لو اختُرق الموقع نفسه لا يصل إلى غيرها على الجهاز. */
const ALLOWED = [
  ["POST", /^\/api\/(info|download|playlist|convert|compress|gif)$/],
  ["GET", /^\/api\/job\/job_h[a-z0-9]+_[a-z0-9]+$/],
  ["DELETE", /^\/api\/job\/job_h[a-z0-9]+_[a-z0-9]+$/],
  ["GET", /^\/files\/job_h[a-z0-9]+_[a-z0-9]+[A-Za-z0-9._-]*$/],
  ["HEAD", /^\/files\/job_h[a-z0-9]+_[a-z0-9]+[A-Za-z0-9._-]*$/],
];
export const taskAllowed = (method, path) => ALLOWED.some(([m, re]) => m === method && re.test(path));

const CHUNK_BYTES = 4 * 1024 * 1024;

/** يجمّع التدفق إلى دفعات متساوية تقريباً، والأخيرة معلّمة. */
async function* chunks(body, size) {
  let parts = [];
  let length = 0;
  if (body) {
    for await (const part of body) {
      parts.push(part);
      length += part.length;
      if (length >= size) { yield { data: Buffer.concat(parts), last: false }; parts = []; length = 0; }
    }
  }
  yield { data: Buffer.concat(parts), last: true };
}

export function createAgent({ gateway, local, privateKey, fetch: http = globalThis.fetch, log = () => {}, chunkBytes = CHUNK_BYTES }) {
  let stopped = false;
  const abort = new AbortController();

  const call = (method, path, { headers = {}, body, timeoutMs }) => http(`${gateway}${path}`, {
    method, body, headers: { ...signHelperRequest(privateKey, method, path), ...headers },
    signal: AbortSignal.any([abort.signal, AbortSignal.timeout(timeoutMs)]),
  });
  const reply = async (id, body, headers) => {
    const res = await call("POST", `/api/helper/reply/${id}`, {
      body, headers: { "Content-Type": "application/octet-stream", ...headers }, timeoutMs: 120_000,
    });
    return res.status === 204;
  };

  async function run(task) {
    const { id, method, path, headers, body } = task;
    try {
      if (!taskAllowed(method, path)) { log(`رُفض مسار غير مسموح: ${method}`); await reply(id, "", { "X-Reply-Failed": "1" }); return; }
      const res = await http(`${local}${path}`, { method, headers, body: body ?? undefined, signal: abort.signal, redirect: "error" });
      const head = {
        "X-Reply-Status": String(res.status),
        "X-Reply-Headers": Buffer.from(JSON.stringify(Object.fromEntries(res.headers))).toString("base64"),
      };
      let first = true;
      for await (const { data, last } of chunks(res.body, chunkBytes)) {
        // 410: غادر الزائر ⇒ الخروج من الحلقة يغلق القراءة المحلية أيضاً
        if (!(await reply(id, data, { ...(first ? head : {}), ...(last ? { "X-Reply-Last": "1" } : {}) }))) return;
        first = false;
      }
    } catch (e) {
      if (stopped) return;
      log(`تعذّر تنفيذ طلب: ${e?.message || e}`);
      await reply(id, "", { "X-Reply-Failed": "1" }).catch(() => { /* انقطع الاتصال */ });
    }
  }

  async function poll() {
    let failures = 0;
    while (!stopped) {
      try {
        const res = await call("GET", "/api/helper/next", { timeoutMs: 60_000 });
        if (res.status === 200) {
          const task = await safeJson(res);
          if (task.id) run(task); // دون انتظار: ملف كبير لا يوقف بقية الطلبات
        } else if (res.status !== 204) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
        if (failures) log("عاد الاتصال بالموقع");
        failures = 0;
      } catch (e) {
        if (stopped) return;
        failures += 1;
        if (failures === 3) log(e?.status === 403 ? "الموقع رفض التوقيع — المفتاح العام المنشور لا يطابق هذا الجهاز" : `الموقع لا يستجيب (${e?.message || e}) — أحاول باستمرار`);
        await new Promise((r) => setTimeout(r, Math.min(30_000, 1000 * 2 ** Math.min(failures, 5))));
      }
    }
  }

  /** هل يقبلنا الموقع الآن؟ رد موقّع على طلب غير موجود: 410 = التوقيع مقبول. */
  async function check() {
    try {
      const { status } = await call("POST", "/api/helper/reply/hello", { body: "", timeoutMs: 90_000 });
      return status === 410 ? "connected" : status === 403 ? "rejected" : "unreachable";
    } catch {
      return "unreachable";
    }
  }

  return {
    check,
    start: (pollers = 4) => { for (let i = 0; i < pollers; i += 1) poll(); },
    stop: () => { stopped = true; abort.abort(); },
  };
}
