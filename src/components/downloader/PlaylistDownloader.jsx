import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { fetchPlaylist, startDownload, cancelJob, fileUrl } from "../../services/api.js";
import { useLang } from "../../context/LangContext.jsx";
import { useAdvOptions } from "../../hooks/useAdvOptions.js";
import { QUALITIES, FORMATS } from "../../utils/detectors.js";
import { followJob, sleep } from "../../utils/jobPolling.js";

/** حدّ الخادم 15 تحميلاً/دقيقة: ننتظر ونعيد بدل إفشال بقية القائمة. */
const RATE_LIMIT_WAIT = 20_000;
const MAX_RATE_RETRIES = 4;

/**
 * PlaylistDownloader — تحميل قوائم التشغيل
 * - يحلل الرابط عبر POST /api/playlist (yt-dlp flat-playlist)
 * - تحديد الكل/إلغاء + تحميل المحدد بالتتابع مع زر إيقاف
 * - لكل عنصر مكتمل رابط حفظ (كان يظهر «تم» فقط بلا أي طريق إلى الملف)
 */
export default function PlaylistDownloader() {
  const { t } = useLang();
  const { adv } = useAdvOptions();
  const [url, setUrl] = useState("");
  const [quality, setQuality] = useState("1080p");
  const [format, setFormat] = useState("mp4");
  const [loading, setLoading] = useState(false);
  const [pl, setPl] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [states, setStates] = useState({}); // index -> { status, progress, fileUrl, fileName, error }
  const [error, setError] = useState("");
  const [bulk, setBulk] = useState(false);
  const run = useRef(null); // { controller, jobId } للجولة الحالية

  const stop = () => {
    const current = run.current;
    run.current = null;
    if (!current) return;
    current.controller.abort();
    if (current.jobId) cancelJob(current.jobId).catch(() => { /* انتهت قبل الإلغاء */ });
  };
  // مغادرة الصفحة توقف التتابع، وإلا بقي يبدأ تحميلات لا يراها أحد
  useEffect(() => stop, []);

  const analyze = async () => {
    if (!url.trim() || bulk) return;
    setLoading(true); setError(""); setPl(null); setStates({});
    try {
      const data = await fetchPlaylist(url.trim());
      setPl(data);
      setSelected(new Set(data.entries.map((_, i) => i)));
    } catch (e) {
      setError(e.message);
    } finally { setLoading(false); }
  };

  const toggle = (i) => {
    setSelected((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n; });
  };

  const toggleAll = () => {
    setSelected((s) => (s.size === pl.entries.length ? new Set() : new Set(pl.entries.map((_, i) => i))));
  };

  const setItem = (i, patch) => setStates((s) => ({ ...s, [i]: { ...s[i], ...patch } }));

  const startOne = async (entryUrl, signal) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await startDownload(entryUrl, { quality, format, extra: adv });
      } catch (e) {
        if (e?.status !== 429 || attempt >= MAX_RATE_RETRIES || signal.aborted) throw e;
        await sleep(RATE_LIMIT_WAIT, signal);
      }
    }
  };

  const downloadSelected = async () => {
    if (!pl || bulk) return;
    const current = { controller: new AbortController(), jobId: null };
    const { signal } = current.controller;
    run.current = current;
    setBulk(true);
    for (const i of [...selected].sort((a, b) => a - b)) {
      if (signal.aborted) break;
      if (states[i]?.status === "done") continue; // إعادة الضغط تكمل الناقص فقط
      const entry = pl.entries[i];
      if (!entry?.url) { setItem(i, { status: "error", error: "" }); continue; }
      setItem(i, { status: "downloading", progress: 0, error: "" });
      try {
        const res = await startOne(entry.url, signal);
        if (signal.aborted) { cancelJob(res.jobId).catch(() => {}); break; }
        current.jobId = res.jobId;
        const job = await followJob(res.jobId, {
          signal,
          onUpdate: (j) => setItem(i, { status: j.status, progress: j.progress || 0 }),
        });
        if (job) setItem(i, { status: job.status, progress: job.progress || 0, fileUrl: job.fileUrl, fileName: job.fileName, error: job.error });
      } catch (e) {
        if (!signal.aborted) setItem(i, { status: "error", error: e.message });
      }
      current.jobId = null;
    }
    if (signal.aborted) {
      setStates((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => ["done", "error"].includes(v.status))));
    }
    if (run.current === current) run.current = null;
    setBulk(false);
  };

  return (
    <div className="card !p-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && analyze()}
          placeholder="https://www.youtube.com/playlist?list=…"
          aria-label={t("playlist.title")}
          className="input-smart flex-1 text-left"
        />
        <button type="button" onClick={analyze} disabled={!url.trim() || loading || bulk} className="btn-primary sm:flex-none">
          {loading ? t("hero.analyzing") : t("hero.fetchBtn")}
        </button>
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="text-[11px] font-bold text-white/50">
          {t("preview.quality")}
          <select value={quality} onChange={(e) => setQuality(e.target.value)} disabled={bulk} className="input-smart mt-1">
            {QUALITIES.map((q) => <option key={q} value={q} className="bg-void-800">{q}</option>)}
          </select>
        </label>
        <label className="text-[11px] font-bold text-white/50">
          {t("preview.format")}
          <select value={format} onChange={(e) => setFormat(e.target.value)} disabled={bulk} className="input-smart mt-1">
            {FORMATS.map((f) => <option key={f.id} value={f.id} className="bg-void-800">{f.id.toUpperCase()}</option>)}
          </select>
        </label>
      </div>

      {error && <div role="alert" className="mt-3 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>}

      <AnimatePresence>
        {pl && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black">{pl.title} — {pl.count} {t("playlist.videos")}</h3>
              <div className="flex items-center gap-2">
                <button type="button" onClick={toggleAll} disabled={bulk} className="btn-ghost !py-2 text-xs">
                  {selected.size === pl.entries.length ? t("playlist.none") : t("playlist.all")}
                </button>
                {bulk ? (
                  <button type="button" onClick={stop} className="btn-ghost !border-red-500/40 !py-2 text-sm !text-red-300">
                    {t("playlist.stop")}
                  </button>
                ) : (
                  <button type="button" onClick={downloadSelected} disabled={selected.size === 0} className="btn-primary !py-2 text-sm">
                    {t("preview.downloadBtn")} ({selected.size})
                  </button>
                )}
              </div>
            </div>
            {pl.truncated && (
              <p className="mt-1 text-xs text-white/50">{t("playlist.truncated").replace("{n}", String(pl.count))}</p>
            )}
            <ul className="mt-2 max-h-96 space-y-1.5 overflow-y-auto pe-1">
              {pl.entries.map((v, i) => {
                const st = states[i];
                return (
                  <li key={`${v.id || v.url}-${i}`} className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2">
                    <input
                      type="checkbox" checked={selected.has(i)} onChange={() => toggle(i)} disabled={bulk}
                      aria-label={v.title} className="h-4 w-4 shrink-0 accent-[#0DBE68]"
                    />
                    <span className="w-8 shrink-0 text-xs text-white/40">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-sm" title={v.title}>{v.title}</span>
                    <span aria-live="polite" className="shrink-0 text-xs font-bold">
                      {!st && <span className="text-white/30">·</span>}
                      {st?.status === "done" && (
                        st.fileUrl
                          ? <a href={fileUrl(st.fileUrl)} download={st.fileName || true} className="text-emerald underline hover:text-mint">{t("playlist.save")}</a>
                          : <span className="text-emerald">{t("preview.done")}</span>
                      )}
                      {(st?.status === "error" || st?.status === "cancelled") && (
                        <span className="text-red-400" title={st.error || undefined}>{t("history.failed")}</span>
                      )}
                      {st && !["done", "error", "cancelled"].includes(st.status) && (
                        <span className="text-mint">{Math.round(st.progress || 0)}%</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
