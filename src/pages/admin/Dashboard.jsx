import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import AdminLayout from "../../layouts/AdminLayout.jsx";
import { useLang } from "../../context/LangContext.jsx";
import { adminStats, adminMessages, isAdmin, adminLogout } from "../../services/adminApi.js";

/** اللوحة الرئيسية — إحصائيات حية + المهام النشطة + الأحدث */
export default function AdminDashboard() {
  const { lang } = useLang();
  const ar = lang === "ar";
  const nav = useNavigate();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [inbox, setInbox] = useState([]);

  // قيم افتراضية حتى لا تنهار الصفحة لو نقص حقل من رد الخادم
  const normalize = (raw) => {
    const r = raw && typeof raw === "object" ? raw : {};
    return {
      ...r,
      // لا سجل تحميلات مركزي ولا حسابات: الأرقام حية من ذاكرة الخادم فقط.
      totals: { jobs: 0, schedules: 0, messages: 0, ...(r.totals || {}) },
      jobs: {
        done: 0,
        error: 0,
        ...(r.jobs || {}),
        active: Array.isArray(r.jobs?.active) ? r.jobs.active : [],
      },
      schedulesPending: r.schedulesPending ?? 0,
      mode: r.mode ?? "—",
    };
  };

  useEffect(() => {
    if (!isAdmin()) { nav("/admin/login"); return; }
    let alive = true;
    const load = () =>
      adminStats()
        .then((d) => { if (alive) { setStats(normalize(d)); setError(""); } })
        .catch((e) => {
          if (!alive) return;
          if (e.status === 401) { adminLogout(); nav("/admin/login"); return; }
          setError(e.message);
        });
    load();
    //كان كل 5s حتى وهو مخفي ⇒ طلبات لا فائدة منها على التبويب الخلفي
    const id = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) load();
    }, 5000);
    return () => { alive = false; clearInterval(id); };
  }, [nav]);

  // رسائل «تواصل معنا» كانت تُعدّ هنا ولا تُعرض في أي مكان ⇒ لا أحد يقرؤها
  const messageCount = stats?.totals?.messages ?? 0;
  useEffect(() => {
    if (!messageCount) { setInbox([]); return; }
    let alive = true;
    adminMessages().then((rows) => { if (alive) setInbox(rows); }).catch(() => { /* تظهر مع الدورة التالية */ });
    return () => { alive = false; };
  }, [messageCount]);

  if (error && !stats) return <AdminLayout><p className="text-red-300">{error}</p></AdminLayout>;
  if (!stats) return <AdminLayout><p className="text-white/50">…</p></AdminLayout>;

  const cards = [
    ["•", ar ? "مهام حالية" : "Live jobs", stats.totals.jobs],
    ["•", ar ? "مهام ناجحة" : "Jobs done", stats.jobs.done],
    ["•", ar ? "مهام فاشلة" : "Jobs failed", stats.jobs.error],
    ["•", ar ? "مجدولة" : "Scheduled", stats.schedulesPending],
    ["•", ar ? "رسائل" : "Messages", stats.totals.messages],
    ["•", "DB", stats.mode],
  ];

  return (
    <>
      <Helmet><title>Admin Dashboard — Vutlo</title></Helmet>
      <AdminLayout>
        <h1 className="text-2xl font-black">{ar ? "لوحة التحكم" : "Dashboard"}</h1>
        {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map(([icon, label, v]) => (
            <div key={label} className="card !p-4">
              <div className="text-xl">{icon}</div>
              <div className="mt-1 text-2xl font-black text-emerald">{v}</div>
              <div className="text-xs text-white/55">{label}</div>
            </div>
          ))}
        </div>
        <h2 className="mt-6 font-black">{ar ? "مهام نشطة" : "Active jobs"} ({stats.jobs.active.length})</h2>
        <div className="mt-2 space-y-1.5">
          {stats.jobs.active.length === 0 && <p className="text-sm text-white/40">—</p>}
          {stats.jobs.active.map((j) => (
            <div key={j.jobId} className="card !p-3">
              <div className="flex justify-between text-xs">
                <span className="truncate font-bold" dir="ltr">{j.url}</span>
                <span className="text-mint">{Math.round(j.progress || 0)}%</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full bg-emerald transition-all" style={{ width: `${j.progress || 0}%` }} />
              </div>
            </div>
          ))}
        </div>

        <h2 className="mt-6 font-black">{ar ? "رسائل التواصل" : "Contact messages"} ({messageCount})</h2>
        <p className="text-xs text-white/40">
          {ar ? "محفوظة في ذاكرة الخادم فقط — تختفي عند إعادة تشغيله." : "Kept in server memory only — cleared when it restarts."}
        </p>
        <div className="mt-2 space-y-1.5">
          {inbox.length === 0 && <p className="text-sm text-white/40">—</p>}
          {inbox.map((m) => (
            <article key={m.id} className="card !p-3">
              <header className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold">{m.name || "—"} · <a className="text-emerald hover:underline" dir="ltr" href={`mailto:${m.email}`}>{m.email}</a></span>
                <time className="text-white/40">{new Date(m.at).toLocaleString(lang)}</time>
              </header>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-white/75" dir="auto">{m.message}</p>
            </article>
          ))}
        </div>
      </AdminLayout>
    </>
  );
}
