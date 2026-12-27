import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  detectPlatform,
  guessThumbnail,
  sourceQualityPlatform,
  suggestQuality,
  QUALITIES,
  FORMATS,
} from "../../utils/detectors.js";
import { toolById, formatForTool, GIF_DEFAULT } from "../../utils/tools.js";
import { useDownload } from "../../hooks/useDownload.js";
import { useAdvOptions } from "../../hooks/useAdvOptions.js";
import { useLang } from "../../context/LangContext.jsx";
import PlatformIcon from "../ui/PlatformIcon.jsx";
import Icon from "../ui/Icon.jsx";
import { convertJob, compressJob, gifJob, fileUrl as absFileUrl, saveToDesktop } from "../../services/api.js";
import { isLocalSite } from "../../config/site.js";
import { fmtBytes } from "../../utils/formatters.js";
import ToolSwitcher from "./ToolSwitcher.jsx";
import YoutubeNotice from "./YoutubeNotice.jsx";
import GifOptions from "./GifOptions.jsx";
import RatingStars from "../ui/RatingStars.jsx";
import useRating from "../../hooks/useRating.js";
import AdvancedOptions from "./AdvancedOptions.jsx";
import ScheduleBox from "./ScheduleBox.jsx";
import PlaylistDownloader from "./PlaylistDownloader.jsx";

/**
 * LinkInput — الأداة الموحدة:
 * 1) يختار المستخدم الأداة (فيديو/صوت/GIF/ضغط/قائمة تشغيل/جدولة)
 * 2) يحلل الرابط → معاينة
 * 3) يختار الجودة/الصيغة → يحمّل (مع كل الخيارات المتقدمة في لوحة واحدة)
 *
 * لا خطط ولا دفع: كل الجودات التي يوفرها المصدر متاحة للجميع.
 */
export default function LinkInput({ compact = false, initialUrl = "" }) {
  const { t, lang } = useLang();
  /*تصويت ما بعد التحميل يذهب للخادم أيضاً (نفس المتجر → يتحدّث عدّاد الصفحة) */
  const { vote } = useRating();
  const [rateErr, setRateErr] = useState("");
  /* قد توجد نسختان من LinkInput في الصفحة (الهيرو + الدعوة) ⇒ معرّف فريد
     للنجوم حتى لا يتشاركا id واسم radio-group مع بطاقة التقييم أو مع بعضهما */
  const starsUid = useId();
  const onRate = (n) => {
    setRateErr("");
    vote(n).catch((e) => setRateErr(e?.message || ""));
  };
  const ar = lang === "ar";
  const [url, setUrl] = useState(initialUrl);
  const [tool, setTool] = useState("video");
  const [quality, setQuality] = useState(() =>
    suggestQuality({ saveData: false, effectiveType: navigator.connection?.effectiveType || "4g" })
  );
  const [format, setFormat] = useState("mp4");
  const [gifOpts, setGifOpts] = useState(GIF_DEFAULT);
  const [detected, setDetected] = useState(null);
  const [toolBusy, setToolBusy] = useState("");
  const [toolMsg, setToolMsg] = useState(null); // {label, fileUrl, size, savedPct}
  const [deskMsg, setDeskMsg] = useState(null); // نتيجة الحفظ على سطح المكتب
  const [deskBusy, setDeskBusy] = useState(false);
  const inputRef = useRef(null);
  const { adv } = useAdvOptions();
  const { status, info, job, progress, stage, error, fetchInfo, download, cancel, reset } = useDownload();

  // خادم نائم يحتاج حتى دقيقة: نشرح الانتظار بدل زر صامت يبدو معلّقاً
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (status !== "fetching") return;
    const id = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(id);
  }, [status]);

  const active = toolById(tool);
  const isPlaylist = active.kind === "playlist";
  const isSchedule = active.kind === "schedule";
  const isBulk = isPlaylist || isSchedule;
  // MP3 صوت فقط ⇒ الجودة لا تُطبَّق عليه (الخادم يحمّل الصوت ba/b مباشرة)
  const audioOnly = format === "mp3";

  // تبديل الأداة يضبط الصيغة على صيغة صالحة لها
  useEffect(() => {
    if (active.formats && !active.formats.includes(format)) setFormat(active.formats[0]);
  }, [tool]);

  //Instant platform detection while typing
  useEffect(() => {
    if (!url.trim()) { setDetected(null); return; }
    const id = setTimeout(() => setDetected(detectPlatform(url)), 80);
    return () => clearTimeout(id);
  }, [url]);

  const thumb = useMemo(() => {
    if (info?.thumbnail) return info.thumbnail;
    if (detected?.platform && detected.videoId)
      return guessThumbnail(url, detected.platform.id, detected.videoId);
    return null;
  }, [info, detected, url]);

  const sourceQuality = detected?.platform ? sourceQualityPlatform(detected.platform.id) : false;

  const handleFetch = () => { if (url.trim() && !isBulk) fetchInfo(url.trim()); };
  const handleDownload = () => {
    if (!url.trim() || isBulk) return;
    setToolMsg(null);
    //كان هنا سقف 1080p للخطة المجانية ⇒ أُزيل مع نظام الدفع
    download(url.trim(), {
      quality,
      format: formatForTool(tool, format),
      extra: adv,
      //خيارات GIF تُرسل مع الطلب (الخادم يقصّها) — بلا هذا كانت تُتجاهل
      gif: toolById(tool).gifOptions ? { ...gifOpts } : undefined,
    });
  };

  /**أدوات ما بعد التحميل: MP3 / ضغط / GIF */
  const runTool = async (kind) => {
    if (!job?.jobId) return;
    setToolBusy(kind); setToolMsg(null);
    try {
      const r = kind === "mp3" ? await convertJob(job.jobId, "mp3")
        : kind === "zip" ? await compressJob(job.jobId, 28)
          : await gifJob(job.jobId, { ...gifOpts });
      const label = kind === "zip" ? t("tools.zipReady") : t("tools.ready").replace("{x}", kind.toUpperCase());
      setToolMsg({ label, ...r });
    } catch (e) {
      setToolMsg({ label: e.message || t("history.failed"), error: true });
    } finally { setToolBusy(""); }
  };

  /** الضغط مدمج في التنزيل: ينزّل ثم يضغط تلقائياً قبل عرض النتيجة */
  const compressAfterDone = active.post === "compress";
  useEffect(() => {
    if (compressAfterDone && status === "done" && job?.jobId && !toolBusy && !toolMsg) runTool("zip");
  }, [compressAfterDone, status, job?.jobId]);

  /* ──الحفظ على سطح مكتب هذا الجهاز ──
     التطبيق يعمل محلياً ⇒ نسخ الملف يتم عبر السيرفر (صلاحية قرص)، فيظهر الملف
     على سطح المكتب مباشرة بلا نافذة "حفظ باسم". الملف المحفوظ = تنزيله، أو
     ناتج أداة (MP3/GIF/ضغط) إن وُجد، والخيار الأحدث أولاً. */
  const toolFile = toolMsg && !toolMsg.error && toolMsg.fileUrl ? String(toolMsg.fileUrl).split("/").pop() : "";
  // سطح المكتب المقصود هو سطح مكتب جهاز الخادم ⇒ لا معنى للزر على موقع منشور
  const desktopTarget = isLocalSite() && job?.status === "done" ? toolFile || job.fileName || "" : "";

  const saveOnDesktop = async () => {
    if (!desktopTarget || deskBusy) return;
    setDeskBusy(true); setDeskMsg(null);
    try {
      const r = await saveToDesktop(desktopTarget);
      setDeskMsg({ ok: true, text: r.path || r.fileName });
    } catch (e) {
      setDeskMsg({ ok: false, text: e.message || (ar ? "تعذّر الحفظ على سطح المكتب" : "Could not save to the Desktop") });
    } finally {
      setDeskBusy(false);
      setTimeout(() => setDeskMsg(null), 8000);
    }
  };

  return (
    <div className="w-full">
      {!compact && <YoutubeNotice />}

      {/* ── 1) الأدوات: كل الميزات في مكان واحد قبل التحميل ── */}
      <ToolSwitcher value={tool} onChange={setTool} className="mb-3" />
      <p className="mb-3 text-xs text-white/45">
        <span className="font-bold text-white/70">{active.icon} {active.label[ar ? "ar" : "en"]}:</span>{" "}
        {active.hint[ar ? "ar" : "en"]}
      </p>

      {/* قائمة التشغيل والجدولة لهما واجهتهما الخاصة (رابط واحد لكل منهما) */}
      {isPlaylist && <PlaylistDownloader />}
      {isSchedule && <ScheduleBox initialUrl={url} />}

      {/* ── Input Field ── */}
      <div className={`card-premium relative overflow-hidden p-1 ${isBulk ? "hidden" : ""}`}>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="relative flex flex-col gap-3 sm:flex-row bg-void-100/50 rounded-[24px] p-1.5">
            <div className="relative flex-1 min-w-0">
              <div className="absolute inset-0 bg-gradient-to-r from-emerald/20 via-transparent to-mint/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-[22px]" />
              <span className="pointer-events-none absolute left-4 top-1/2 z-20 flex -translate-y-1/2 text-white/40">
                <Icon name="link" size={20} />
              </span>
              <input
                ref={inputRef}
                dir="ltr"
                value={url}
                onChange={(e) => { setUrl(e.target.value); if (status !== "idle") reset(); }}
                onKeyDown={(e) => e.key === "Enter" && handleFetch()}
                placeholder={t("hero.placeholder")}
                aria-label={t("hero.placeholder")}
                inputMode="url"
                className="input-premium relative z-10 pl-14 pr-12 py-4 text-left bg-transparent"
                autoComplete="off"
                spellCheck={false}
              />
              {/* Platform badge — التوسيط على الحاوية: transform الخاص بـframer-motion
                  يلغي -translate-y-1/2 على العنصر نفسه فتنزاح الشارة لأسفل الحقل */}
              <div className="pointer-events-none absolute inset-y-0 right-3 z-20 flex items-center">
              <AnimatePresence>
                {detected?.platform && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.9, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    className="badge badge-emerald"
                    style={{ borderColor: detected.platform.color + "66" }}
                  >
                    {/*الاسم + الزمن كانا يغطيان النص المكتوب على الجوال
                        (الشارة تتجاوز المساحة المحجوزة pr-12 عند الوضوح الضيق)
                        ⇒ على <640 نعرض الأيقونة فقط وتظل الكتابة ظاهرة. */}
                    <PlatformIcon id={detected.platform.id} size={18} label={detected.platform.name} />
                    <span className="hidden sm:inline">{detected.platform.name}</span>
                    <span className="hidden sm:inline opacity-60 text-[10px]">· {detected.ms}ms</span>
                  </motion.span>
                )}
              </AnimatePresence>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                onClick={handleFetch}
                disabled={!url.trim() || status === "fetching"}
                className="btn-primary flex-1 sm:flex-none group"
              >
                <span className="flex items-center justify-center gap-2">
                  {status === "fetching" ? (
                    <>
                      <svg className="animate-spin" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10" strokeOpacity="0.25"/><path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1"/></svg>
                      {t("hero.analyzing")}
                    </>
                  ) : (
                    t("hero.fetchBtn")
                  )}
                </span>
                <span className="absolute inset-0 bg-gradient-to-r from-emerald-light to-emerald opacity-0 group-hover:opacity-20 transition-opacity rounded-[22px]" />
              </button>
            </div>
          </div>

          {/* Quick Platform Chips */}
          {!compact && !isBulk && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.3 }}
              className="flex flex-wrap items-center gap-2 px-3 pb-2 pt-2.5 text-[11px] text-white/45"
            >
              <span className="font-medium">{t("hero.tryLabel")}:</span>
              {["YouTube", "TikTok", "Instagram", "X", "Facebook", "Reddit"].map((p) => (
                //كان hover فقط بلا onClick ⇒ يبدو قابلاً للضغط فيحاول المستخدم الضغط
                // عليه مراراً بلا أي شيء يحدث. أزلنا التأثير التفاعلي.
                <span
                  key={p}
                  aria-hidden="true"
                  className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-white/60"
                >
                  {p}
                </span>
              ))}
            </motion.div>
          )}
        </motion.div>
      </div>

      {slow && !isBulk && (
        <p role="status" className="mt-3 px-3 text-sm text-white/55">{t("hero.slowHint")}</p>
      )}

      {/* ── Error Toast ── */}
      <AnimatePresence>
        {error && !isBulk && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            role="alert"
            className="mt-3 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 flex items-center gap-3 text-sm"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
            <span className="text-red-200">{error}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Preview Card ── */}
      <AnimatePresence>
        {!isBulk && (status === "ready" || status === "downloading" || status === "done") && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="mt-4 card-premium overflow-hidden p-4 sm:p-5"
          >
            <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
              {/* Thumbnail */}
              <div className="relative aspect-video overflow-hidden rounded-2xl bg-void-200">
                {thumb ? (
                  <motion.img
                    src={thumb}
                    alt=""
                    className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                    initial={{ scale: 1.05 }}
                    animate={{ scale: 1 }}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-white/25">
                    <Icon name="film" size={44} strokeWidth={1.5} />
                  </div>
                )}
                {info?.durationSec > 0 && (
                  <span className="absolute bottom-3 right-3 rounded-lg bg-black/80 backdrop-blur px-2.5 py-1 text-xs font-black">
                    {info.duration}
                  </span>
                )}
                {status === "downloading" && (
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex items-end justify-center p-4">
                    <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <motion.div
                        className="h-full bg-gradient-to-r from-emerald via-mint to-emerald"
                        animate={{ width: `${progress}%` }}
                        transition={{ duration: 0.3, ease: "easeOut" }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Info & Controls */}
              <div className="flex flex-col justify-between">
                <div>
                  <h3 className="text-xl sm:text-2xl font-black leading-snug">
                    {info?.title || t("preview.readyTitle")}
                  </h3>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {sourceQuality && (
                      <span className="badge badge-emerald flex items-center gap-1">
                        {t("preview.noWatermark")}
                      </span>
                    )}
                    {detected?.platform && (
                      <span className="badge badge-neutral flex items-center gap-1">
                        {t("preview.detectedIn")} {detected.ms}ms
                      </span>
                    )}
                    {info?.uploader && (
                      <span className="badge badge-neutral flex items-center gap-1">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                        {info.uploader}
                      </span>
                    )}
                    {info?.durationSec > 0 && (
                      <span className="badge badge-neutral flex items-center gap-1">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                        {info.duration}
                      </span>
                    )}
                  </div>

                  {/* Quality Selector — يظهر فقط للأدوات التي تدعم الجودة (وليس MP3: صوت فقط) */}
                  {active.qualities && !audioOnly && (
                    <div className="mt-5">
                      <label className="block text-xs font-black text-white/60 mb-2">
                        {t("preview.quality")}
                      </label>
{/*كانت motion.button + whileHover/whileTap: تحريك الزر أثناء
                          الضغط (scale) يجعل mousedown وmouseup يقعان على
                          عنصرين مختلفين ⇒ لا يُطلَق click ⇒ يجب ضغط الزر أكثر من
                          مرة. الآن زر عادي بلا transform وتغيير لوني فقط،
                          وضغطة واحدة تكفي (فأرة/لمس/لوحة مفاتيح). */}
                      <div className="flex flex-wrap gap-2">
                        {QUALITIES.map((q) => (
                          <button
                            type="button"
                            key={q}
                            onClick={() => setQuality(q)}
                            /* الاختيار يتم عند الضغط نفسه (pointerdown) لا عند
                               CLICK: لو ضاع الحدث لأي سبب (تحريك تحت المؤشر،
                               عنصر يعلو الزر، لمسة متقطعة) يبقى الاختيار
                               مضموناً بضغطة واحدة. */
                            onPointerDown={() => setQuality(q)}
                            title={q}
                            aria-pressed={quality === q}
                            className={`select-none touch-manipulation rounded-xl px-3 py-2 text-xs font-black transition-colors duration-150 ${
                              quality === q
                                ? "bg-gradient-to-r from-emerald to-emerald-dark text-on-accent shadow-[0_4px_20px_rgba(13,190,104,0.4)]"
                                : "bg-white/5 text-white/70 hover:bg-emerald/15 hover:text-white hover:border-emerald/30 border border-white/10"
                            }`}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Format Selector — صيغ الأداة المختارة فقط */}
                  <div className="mt-4">
                    <label className="block text-xs font-black text-white/60 mb-2">{t("preview.format")}</label>
                    <div className="flex flex-wrap gap-2">
                      {(active.formats || []).map((fid) => {
                        const f = FORMATS.find((x) => x.id === fid) || { id: fid, desc: "" };
                        return (
                          <button
                            type="button"
                            key={f.id}
                            onClick={() => setFormat(f.id)}
                            onPointerDown={() => setFormat(f.id)}
                            title={f.desc}
                            aria-pressed={format === f.id}
                            className={`select-none touch-manipulation rounded-xl px-3 py-2 text-xs font-black transition-colors duration-150 ${
                              format === f.id
                                ? "bg-gradient-to-r from-mint to-emerald text-on-accent"
                                : "bg-white/5 text-white/70 hover:bg-emerald/15 hover:text-white hover:border-emerald/30 border border-white/10"
                            }`}
                          >
                            {f.id.toUpperCase()}
                          </button>
                        );
                      })}
                      {active.formats?.length === 1 && (
                        <span className="self-center text-[11px] text-white/40">
                          {t("tools.lockedFormat")}
                        </span>
                      )}
                    </div>
                  </div>

                  {/*خيارات GIF الكاملة — تُرسل مع طلب التنزيل */}
                  {active.gifOptions && (
                    <GifOptions value={gifOpts} onChange={setGifOpts} durationSec={info?.durationSec} compact={compact} />
                  )}
                </div>

                {/* Download Button / Progress */}
                <div className="mt-6 pt-4 border-t border-white/10">
                  {status === "downloading" ? (
                    <div className="space-y-3">
                      <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                        <motion.div
                          className="h-full progress-shimmer rounded-full"
                          animate={{ width: `${progress}%` }}
                          transition={{ duration: 0.3, ease: "easeOut" }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs text-white/50">
                          {Math.round(progress)}% — {job?.notice || (stage === "processing" ? t("preview.processing") : t("preview.preparing"))}
                        </p>
                        <button onClick={cancel} className="btn-ghost !py-1.5 !px-3 text-xs !border-red-500/40 !text-red-300">
                         {t("preview.cancel")}
                        </button>
                      </div>
                      {/*بيانات حيّة من yt-dlp: الحجم/السرعة/المتبقّي — تظهر أن
                          التحميل ينساب فعلاً حتى لو كان الشريط يتحرك ببطء على ملف ضخم */}
                      {job?.progressInfo?.speed && (
                        <div className="flex items-center justify-between text-[10px] font-mono text-white/40" dir="ltr">
                          <span>
                            {job.progressInfo.size ? <>{job.progressInfo.size} @ </> : null}{job.progressInfo.speed}
                          </span>
                          {job.progressInfo.eta && <span>ETA {job.progressInfo.eta}</span>}
                        </div>
                      )}
                    </div>
                  ) : status === "done" ? (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="badge badge-success flex items-center gap-1 text-sm">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                          {t("preview.done")}
                        </span>
                        {job?.size > 0 && <span className="text-xs text-white/45">{fmtBytes(job.size)}</span>}
                      </div>

                      {/* رابط الحفظ الحقيقي + نسخة سطح المكتب (محلياً فقط) */}
                      <div className="flex flex-wrap items-center gap-2">
                      {job?.fileUrl && (
                        <a
                          href={absFileUrl(job.fileUrl)}
                          download={job.fileName || true}
                          className="btn-primary w-full sm:w-auto group"
                        >
                          <span className="flex items-center justify-center gap-2 relative z-10">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                            {t("preview.saveFile")}
                          </span>
                          <span className="absolute inset-0 bg-gradient-to-r from-emerald-light to-emerald opacity-0 group-hover:opacity-20 transition-opacity rounded-[22px]" />
                        </a>
                      )}

                      {desktopTarget && (
                        <button
                          type="button"
                          onClick={saveOnDesktop}
                          disabled={deskBusy}
                          className="btn-ghost inline-flex items-center gap-2 !py-3 text-xs"
                        >
                          <Icon name="desktop" size={16} /> {deskBusy ? "…" : ar ? "سطح المكتب" : "Desktop"}
                        </button>
                      )}
                      </div>

                      {/*أدوات ما بعد التحميل — بديل سريع لكل أداة */}
                      {job?.format !== "mp3" && !compressAfterDone && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                          <span className="text-xs font-bold text-white/45">{t("preview.tools")}:</span>
                          <button onClick={() => runTool("mp3")} disabled={!!toolBusy} className="btn-ghost !px-3 !py-1.5 text-xs">
                            {toolBusy === "mp3" ? "…" : "MP3"}
                          </button>
                          <button onClick={() => runTool("zip")} disabled={!!toolBusy} className="btn-ghost !px-3 !py-1.5 text-xs">
                            {toolBusy === "zip" ? "…" : t("tools.compress")}
                          </button>
                          <button onClick={() => runTool("gif")} disabled={!!toolBusy} className="btn-ghost !px-3 !py-1.5 text-xs">
                            {toolBusy === "gif" ? "…" : "GIF"}
                          </button>
                        </div>
                      )}
                      {compressAfterDone && toolBusy === "zip" && (
                        <p className="text-xs text-mint">{t("tools.compressing")}</p>
                      )}

                      {toolMsg && (
                        toolMsg.error ? (
                          <p className="text-xs text-red-300">{toolMsg.label}</p>
                        ) : (
                          <a href={absFileUrl(toolMsg.fileUrl)} download className="btn-ghost btn-primary-sm !text-xs">
                           {toolMsg.label}{toolMsg.size > 0 && ` — ${fmtBytes(toolMsg.size)}`}
                            {toolMsg.savedPct > 0 && ` (${t("tools.savedPct").replace("{n}", String(toolMsg.savedPct))})`}
                          </a>
                        )
                      )}

                      {/*نجوم التقييم — نفس النجوم، ويُرصد تصويتها في الخادم */}
                      <RatingStars className="mt-1" onChange={onRate} uid={starsUid} />
                      {rateErr && (
                        <p className="text-xs font-bold text-red-300" role="alert">{rateErr}</p>
                      )}

                      <button onClick={reset} className="btn-ghost !py-2 text-xs">{t("preview.newLink")}</button>
                    </motion.div>
                  ) : (
                    /*كان motion.button مع whileTap={{scale:0.98}}: التصغير
                       أثناء الضغط يحرّك الزر تحت المؤشر فيضيع onclick ⇒ المستخدم
                       يضغط مرتين. زر عادي بلا transform. */
                    <button
                      onClick={handleDownload}
                      className="btn-primary w-full sm:w-auto group"
                    >
                      <span className="flex items-center justify-center gap-2 relative z-10">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        {active.icon} {t("preview.downloadBtn")} · {formatForTool(tool, format).toUpperCase()}
                        {active.qualities && !audioOnly && ` · ${quality}`}
                      </span>
                      <span className="absolute inset-0 bg-gradient-to-r from-emerald-light to-emerald opacity-0 group-hover:opacity-20 transition-opacity rounded-[22px]" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── 4) الخيارات المتقدمة: قص + ترجمة + كلمة سر + خيوط (مشتركة) ── */}
      {!isBulk && !compact && <AdvancedOptions />}

      {/* ──زر تحميل ثابت في الزاوية: الملف يظهر على سطح المكتب مباشرة ── */}
      {!compact && !isBulk && desktopTarget && (
        <div className="fixed bottom-6 end-6 z-40 flex flex-col items-end gap-2">
          {deskMsg && (
            <div
              role="status"
              className={`max-w-[70vw] break-all rounded-2xl border px-3 py-2 text-xs font-bold shadow-lg backdrop-blur ${
                deskMsg.ok
                  ? "border-emerald/40 bg-emerald/15 text-emerald"
                  : "border-red-500/40 bg-red-500/10 text-red-300"
              }`}
            >
              {deskMsg.ok && (ar ? "حُفظ على سطح المكتب: " : "Saved to Desktop: ")}
              {deskMsg.text}
            </div>
          )}
          <button
            type="button"
            onClick={saveOnDesktop}
            disabled={deskBusy}
            title={ar ? "نسخ الملف إلى سطح مكتب هذا الجهاز" : "Copy the file to this computer's Desktop"}
            className="btn-primary !px-4 !py-3 shadow-glow disabled:opacity-60"
          >
            <span className="flex items-center gap-2 text-sm font-black">
              <Icon name="desktop" size={18} /> {deskBusy ? "…" : ar ? "حفظ على سطح المكتب" : "Save to Desktop"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}