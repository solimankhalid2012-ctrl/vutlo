import { getJob } from "../services/api.js";
import { pick } from "./lang.js";

export const FINISHED = ["done", "error", "cancelled"];

/** انتظار قابل للإلغاء عبر AbortSignal. */
export const sleep = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const id = setTimeout(done, ms);
    function done() {
      clearTimeout(id);
      signal?.removeEventListener("abort", done);
      resolve();
    }
    signal?.addEventListener("abort", done);
  });

/**
 * يتابع مهمة حتى تنتهي. طلب واحد في كل مرة (لا setInterval متداخل)، ويتسامح
 * مع انقطاع قصير أو 429؛ خطأ عابر واحد كان يُعلن فشل عنصر ما زال يُحمَّل.
 * @returns {Promise<object|null>} المهمة المنتهية، أو null إن أُلغي الانتظار
 */
export async function followJob(jobId, { signal, onUpdate, everyMs = 1500, maxFails = 10, timeoutMs = 60 * 60_000 } = {}) {
  const until = Date.now() + timeoutMs;
  let fails = 0;
  while (!signal?.aborted) {
    let limited = false;
    try {
      const job = await getJob(jobId);
      if (signal?.aborted) return null;
      fails = 0;
      onUpdate?.(job);
      if (FINISHED.includes(job.status)) return job;
    } catch (e) {
      limited = e?.status === 429;
      // 403/404 نهائية: المهمة ليست لهذا التبويب أو حُذفت
      if ([403, 404].includes(e?.status)) return { jobId, status: "error", error: e.message };
      if (e?.status !== 429) fails += 1; // 429 = تمهّل، وليس فشلاً
      if (fails >= maxFails) return { jobId, status: "error", error: e?.message || pick("تعذّر متابعة المهمة", "Could not follow the task") };
    }
    if (Date.now() > until) return { jobId, status: "error", error: pick("انتهت المهلة", "Timed out") };
    await sleep(everyMs * (fails + 1) * (limited ? 5 : 1), signal);
  }
  return null;
}
