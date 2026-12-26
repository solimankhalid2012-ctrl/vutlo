import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useLang } from "../../context/LangContext.jsx";
import { scheduleDownload, getSchedules, cancelSchedule, getJob, fileUrl } from "../../services/api.js";
import { useAdvOptions } from "../../hooks/useAdvOptions.js";
import { FINISHED } from "../../utils/jobPolling.js";

const REFRESH_MS = 10_000;

/** حالة العرض: الجدولة «done» تعني أن التحميل بدأ، وتقدّمه الحقيقي في المهمة. */
const viewOf = (s, job) => {
  if (s.status !== "done" || !job) return s.status;
  return job.status === "done" ? "ready" : job.status === "error" || job.status === "cancelled" ? "error" : "downloading";
};

/**
 * ScheduleBox — يحفظ رابطاً ووقتاً، ثم يتابع المهمة حتى رابط الملف.
 * كانت القائمة تتوقف عند كلمة «done» الإنجليزية بلا أي طريق إلى الملف الناتج.
 * يستخدم نفس vv-adv المستخدم في التحميل الفوري (قص/ترجمة/خيوط).
 */
export default function ScheduleBox({ initialUrl = "" }) {
  const { t, lang } = useLang();
  const { adv } = useAdvOptions();
  const [url, setUrl] = useState(initialUrl);
  const [runAt, setRunAt] = useState("");
  const [quality, setQuality] = useState("1080p");
  const [format, setFormat] = useState("mp4");
  const [scheds, setScheds] = useState([]);
  const [jobs, setJobs] = useState({}); // jobId -> job
  const [msg, setMsg] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const settled = useRef({}); // مهام انتهت ⇒ لا نعيد سؤال الخادم عنها

  const refresh = useCallback(async () => {
    try {
      const rows = await getSchedules();
      if (!alive.current) return rows;
      setScheds(rows);
      await Promise.all(rows.filter((s) => s.jobId && !settled.current[s.jobId]).map(async (s) => {
        // 404: المهمة أقدم من ساعة فحُذف سجلّها ⇒ نعرضها منتهية لا «جارية» للأبد
        const job = await getJob(s.jobId).catch((e) => (e?.status === 404 ? { status: "error", error: e.message } : null));
        if (!job || !alive.current) return;
        if (FINISHED.includes(job.status)) settled.current[s.jobId] = true;
        setJobs((j) => ({ ...j, [s.jobId]: job }));
      }));
      return rows;
    } catch {
      return null; // القائمة ثانوية: الشبكة قد تعود في الدورة التالية
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    let timer = null;
    let active = true;
    const loop = async () => {
      // مع جدولة معلّقة نتابع حتى والتبويب مخفي: هذا الطلب نفسه يُبقي الخادم
      // المجاني مستيقظاً، ونومه قبل الموعد كان يُسقط الجدولة.
      const rows = document.hidden && !active ? null : await refresh();
      if (rows) active = rows.some((s) => ["pending", "running"].includes(s.status) || (s.jobId && !settled.current[s.jobId]));
      if (alive.current) timer = setTimeout(loop, active ? REFRESH_MS : REFRESH_MS * 6);
    };
    loop();
    return () => { alive.current = false; clearTimeout(timer); };
  }, [refresh]);

  useEffect(() => { if (initialUrl) setUrl(initialUrl); }, [initialUrl]);

  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), msg.ok ? 3000 : 7000);
    return () => clearTimeout(id);
  }, [msg]);

  const save = async () => {
    if (!url.trim() || !runAt || busy) return;
    setBusy(true);
    try {
      await scheduleDownload({ ...adv, url: url.trim(), runAt: new Date(runAt).toISOString(), quality, format });
      setMsg({ ok: true, text: t("sched.ok") });
      setUrl(""); setRunAt("");
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const doCancel = async (id) => {
    try { await cancelSchedule(id); refresh(); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  };

  return (
    <div className="card mt-3">
      <h2 className="font-black">{t("sched.title")}</h2>
      <p className="mt-1 text-sm text-white/55">{t("sched.subtitle")}</p>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…" aria-label="URL" className="input-smart flex-1 text-left"
        />
        <input
          type="datetime-local" value={runAt} onChange={(e) => setRunAt(e.target.value)}
          className="input-smart sm:w-56" title={t("sched.when")} aria-label={t("sched.when")}
        />
        <button type="button" onClick={save} disabled={!url.trim() || !runAt || busy} className="btn-primary sm:flex-none">{t("sched.save")}</button>
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <select value={quality} onChange={(e) => setQuality(e.target.value)} aria-label={t("preview.quality")} className="input-smart">
          {["720p", "1080p", "1440p", "2160p (4K)", "4320p (8K)"].map((q) => (
            <option key={q} value={q} className="bg-void-800">{q}</option>
          ))}
        </select>
        <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label={t("preview.format")} className="input-smart">
          {["mp4", "mp3", "webm", "mkv", "gif"].map((f) => (
            <option key={f} value={f} className="bg-void-800">{f.toUpperCase()}</option>
          ))}
        </select>
      </div>

      {msg && (
        <p role="status" aria-live="polite" className={`mt-2 text-sm ${msg.ok ? "text-mint" : "text-red-300"}`}>
          {msg.text}
        </p>
      )}

      <p className="mt-3 text-xs text-white/45">{t("sched.keepOpen")}</p>
      <div className="mt-2 space-y-1.5">
        {scheds.length === 0 && <p className="text-xs text-white/35">{t("sched.empty")}</p>}
        <AnimatePresence initial={false}>
          {scheds.map((s) => {
            const job = s.jobId ? jobs[s.jobId] : null;
            const view = viewOf(s, job);
            const reason = s.error || job?.error;
            return (
              <motion.div
                key={s.id}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-sm"
              >
                <span
                  className={`chip ${view === "error" ? "!border-red-500/40 !bg-red-500/10 !text-red-300" : ["pending", "downloading", "ready"].includes(view) ? "" : "!border-white/20 !bg-white/5 !text-white/50"}`}
                  title={reason || undefined}
                >
                  {view === "downloading" ? `${Math.round(job.progress || 0)}%` : t(`sched.status.${view}`)}
                </span>
                <span className="min-w-0 flex-1 truncate" dir="ltr">{s.url}</span>
                <span className="shrink-0 text-xs text-white/40">{new Date(s.runAt).toLocaleString(lang)}</span>
                {view === "ready" && job.fileUrl && (
                  <a href={fileUrl(job.fileUrl)} download={job.fileName || true} className="shrink-0 text-xs font-bold text-emerald underline hover:text-mint">
                    {t("playlist.save")}
                  </a>
                )}
                {s.status === "pending" && (
                  <button type="button" onClick={() => doCancel(s.id)} className="shrink-0 text-xs text-red-300 hover:text-red-200">{t("preview.cancel")}</button>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
