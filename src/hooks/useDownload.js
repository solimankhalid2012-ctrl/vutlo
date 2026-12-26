import { useCallback, useEffect, useRef, useState } from "react";
import { fetchVideoInfo, startDownload, getJob, cancelJob } from "../services/api.js";
import { pick } from "../utils/lang.js";

const POLL_MS = 1500;
const MAX_POLL_FAILS = 12; // نحو دقيقتين بتباعد متزايد: انقطاع قصير لا يعني فشل التحميل
const MAX_POLL_MS = 90 * 60 * 1000; // أطول من سقف الخادم (ساعة) ⇒ يُنهيه الخادم لا نحن

/**
 * useDownload — مدير التحميلات المدمج (multi-thread + resume + history)
 * - يجلب معلومات الفيديو من /api/info
 * - يبدأ التحميل من /api/download ثم يراقب التقدم الحقيقي عبر /api/job/:id
 * - عند النجاح: رابط تنزيل حقيقي + اسم الملف + الحجم + أدوات (mp3/ضغط/gif)
 */
export function useDownload() {
  const [status, setStatus] = useState("idle"); // idle|fetching|ready|downloading|done|error
  const [info, setInfo] = useState(null);
  const [job, setJob] = useState(null);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const timer = useRef(null);
  const jobId = useRef(null);
  // معرّف جولة الاستطلاع: أي حلقة سابقة تصبح مهملة فور بدء جولة جديدة
  const round = useRef(0);

  const stopPolling = useCallback(() => {
    round.current += 1;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const fetchInfo = useCallback(async (url) => {
    stopPolling();
    const myRound = round.current;
    setStatus("fetching"); setError("");
    try {
      const data = await fetchVideoInfo(url);
      // غيّر المستخدم الرابط أثناء التحليل: معاينة الرابط القديم لا تُعرض
      // فوق الجديد، وإلا ضغط «تحميل» على فيديو ونزّل غيره.
      if (myRound !== round.current) return null;
      setInfo(data); setStatus("ready");
      try {
        const stored = JSON.parse(localStorage.getItem("vv-history") || "[]");
        const rest = (Array.isArray(stored) ? stored : []).filter((x) => x?.url !== url);
        const entry = { url, title: data.title, at: Date.now(), thumb: data.thumbnail };
        localStorage.setItem("vv-history", JSON.stringify([entry, ...rest].slice(0, 100)));
      } catch { /* التخزين محجوب: السجل ميزة ثانوية */ }
      return data;
    } catch (e) {
      if (myRound !== round.current) return null;
      setError(e.message || pick("تعذّر جلب معلومات الفيديو", "Could not fetch the video details"));
      setStatus("error");
      return null;
    }
  }, [stopPolling]);

  const download = useCallback(async (url, { quality = "1080p", format = "mp4", extra, gif } = {}) => {
    setStatus("downloading"); setProgress(0); setStage(""); setError(""); setJob(null);
    stopPolling();
    jobId.current = null;
    const myRound = round.current;
    try {
      const res = await startDownload(url, { quality, format, extra, gif });
      // ألغى المستخدم أو أعاد الضبط قبل وصول المعرّف: المهمة بدأت على الخادم
      // فعلاً، فنوقفها هناك أيضاً بدل تركها تعمل بلا متابع.
      if (myRound !== round.current) {
        if (res?.jobId) cancelJob(res.jobId).catch(() => {});
        return null;
      }
      jobId.current = res?.jobId || null;
      if (!res?.jobId) { setError(pick("لم يُرجع الخادم معرّف المهمة", "The server did not return a task ID")); setStatus("error"); return null; }
      setJob(res);

      //كان setInterval(async) ⇒ طلبات متداخلة تتراكم إذا استغرق الرد أكثر من 1.5s،
      // وتبقى تعمل بعد إزالة المكوّن فتحديث حالة على مكوّن مُزال.
      // الآن: setTimeout ذاتي الجدولة (بلا تداخل) + تسامح مع انقطاع مؤقت + سقف زمني.
      const startedAt = Date.now();
      let fails = 0;
      const tick = async () => {
        if (myRound !== round.current) return;
        try {
          const j = await getJob(res.jobId);
          if (myRound !== round.current) return;
          fails = 0;
          setJob(j);
          setProgress(j.progress || 0);
          setStage(j.stage || "");
          if (j.status === "done") { stopPolling(); setProgress(100); setStatus("done"); return; }
          if (j.status === "error") { stopPolling(); setError(j.error || pick("فشل التحميل", "Download failed")); setStatus("error"); return; }
          if (j.status === "cancelled") { stopPolling(); setError(j.error || pick("أُلغيت المهمة", "Task cancelled")); setStatus("error"); return; }
        } catch (e) {
          if (myRound !== round.current) return;
          // 403/404 ليست انقطاعاً عابراً: المهمة لتبويب آخر أو حُذفت
          if (e?.status === 403) { stopPolling(); setError(pick("هذه المهمة بدأت في تبويب آخر — أعد التحميل من هذه الصفحة", "This task was started in another tab — start it again from this page")); setStatus("error"); return; }
          if (e?.status === 404) { stopPolling(); setError(pick("المهمة لم تعد موجودة على الخادم — أعد التحميل", "The task no longer exists on the server — start it again")); setStatus("error"); return; }
          // 429 يعني «تمهّل» لا «فشل»: ننتظر أكثر دون احتسابه
          fails += e?.status === 429 ? 0 : 1;
          if (e?.status === 429) { timer.current = setTimeout(tick, POLL_MS * 5); return; }
          if (fails >= MAX_POLL_FAILS) {
            stopPolling();
            setError(pick("تعذّر متابعة التحميل بعد عدة محاولات — قد يكون الاتصال غير مستقر", "Lost track of the download after several attempts — the connection may be unstable"));
            setStatus("error");
            return;
          }
        }
        if (Date.now() - startedAt > MAX_POLL_MS) {
          stopPolling();
          setError(pick("تجاوز التحميل الحد الزمني — جرّب جودة أقل", "The download exceeded the time limit — try a lower quality"));
          setStatus("error");
          return;
        }
        timer.current = setTimeout(tick, POLL_MS * (1 + fails));
      };
      timer.current = setTimeout(tick, POLL_MS);
      return res;
    } catch (e) {
      if (myRound !== round.current) return null;
      setError(e.message || pick("فشل بدء التحميل", "Could not start the download"));
      setStatus("error");
      return null;
    }
  }, [stopPolling]);

  /**إلغاء مهمة جارية */
  const cancel = useCallback(async () => {
    const id = jobId.current;
    stopPolling(); // قبل وصول المعرّف: download() نفسها تلغي المهمة عند وصوله
    jobId.current = null;
    setError(pick("أُلغيت المهمة", "Task cancelled"));
    setStatus("error");
    if (id) await cancelJob(id).catch(() => { /* انتهت قبل الإلغاء */ });
  }, [stopPolling]);

  const reset = useCallback(() => {
    stopPolling();
    jobId.current = null;
    setStatus("idle"); setInfo(null); setJob(null); setProgress(0); setStage(""); setError("");
  }, [stopPolling]);

  return { status, info, job, progress, stage, error, fetchInfo, download, cancel, reset };
}
