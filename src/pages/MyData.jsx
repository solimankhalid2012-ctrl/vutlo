import React, { useState } from "react";
import { Helmet } from "react-helmet-async";
import Header from "../components/common/Header.jsx";
import Footer from "../components/common/Footer.jsx";
import { useLang } from "../context/LangContext.jsx";
import { OPERATOR } from "../data/legal.js";
import { withdrawRating } from "../services/ratingApi.js";
import { guestId } from "../utils/guest.js";
import { withdrawConsent } from "../utils/consent.js";

/**
 * لا توجد حسابات: بيانات الضيف كلها محلية في المتصفح أو مؤقتة على الخادم.
 * نوفّر هنا تصديراً بصيغة JSON وحقوق السحب والإزالة دون تسجيل دخول.
 */
const copy = {
  ar: {
    title: "بياناتي وحقوقي",
    intro: "أنت تصفح كضيف: لا بريد ولا كلمة مرور ولا حساب. البيانات المخزّنة في متصفحك قابلة للتصدير والحذف من هنا مباشرة، والملفات على الخادم تنتهي تلقائياً.",
    export: "تصدير بيانات المتصفح (JSON)",
    exported: "تم تنزيل الملف",
    clearHistory: "حذف سجل التحميل المحلي",
    historyCleared: "تم حذف السجل المحلي",
    rating: "سحب تقييمي",
    ratingDone: "تم سحب التقييم",
    consent: "إعادة إظهار شريط الموافقة",
    consentDone: "سيظهر الشريط بعد إعادة التحميل",
    emailUs: "لأي طلب آخر: " + OPERATOR.privacy,
    fail: "تعذّر إكمال الطلب",
    guestKey: "معرّف هذا التبويب (مؤقت)",
  },
  en: {
    title: "My data & rights",
    intro: "You browse as a guest: no email, password or account. Everything stored in this browser can be exported or removed here, and server-side files expire automatically.",
    export: "Export browser data (JSON)",
    exported: "File downloaded",
    clearHistory: "Clear local download history",
    historyCleared: "Local history cleared",
    rating: "Withdraw my rating",
    ratingDone: "Rating withdrawn",
    consent: "Show the consent bar again",
    consentDone: "The bar will appear after reload",
    emailUs: "For anything else: " + OPERATOR.privacy,
    fail: "Request failed",
    guestKey: "This tab's temporary ID",
  },
};

const LOCAL_KEYS = ["vv-history", "vv-rater", "vv-consent", "vv-lang", "vv-adv", "vv-guest", "vv-terms-accepted"];

export default function MyData() {
  const { lang } = useLang();
  const t = copy[lang === "ar" ? "ar" : "en"];
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn, okMsg) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await fn();
      setNotice(okMsg);
    } catch (e) {
      setError(e?.message || t.fail);
    } finally {
      setBusy(false);
    }
  };

  const doExport = () => run(() => {
    const data = { exportedAt: new Date().toISOString(), guestId: guestId() };
    for (const key of LOCAL_KEYS) {
      const raw = localStorage.getItem(key) ?? sessionStorage.getItem(key);
      if (raw) {
        try { data[key] = JSON.parse(raw); } catch { data[key] = raw; }
      }
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "vutlo-guest-data.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, t.exported);

  const clearHistory = () => run(() => {
    localStorage.removeItem("vv-history");
    try { sessionStorage.removeItem("vv-downloads"); } catch { /* لا يوجد */ }
  }, t.historyCleared);

  const doWithdrawRating = () => run(() => withdrawRating(lang), t.ratingDone);

  const resetConsent = () => run(() => {
    withdrawConsent();
    setNotice(t.consentDone);
  }, t.consentDone);

  return (
    <>
      <Helmet><title>{t.title} — Vutlo</title></Helmet>
      <Header />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-3xl font-black">{t.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-white/65">{t.intro}</p>
        {notice && <p role="status" className="mt-4 rounded-xl border border-emerald/40 p-3 text-sm text-emerald">{notice}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-400/40 p-3 text-sm text-red-300">{error}</p>}

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <button type="button" className="btn-primary" disabled={busy} onClick={doExport}>{t.export}</button>
          <button type="button" className="btn-ghost" onClick={clearHistory} disabled={busy}>{t.clearHistory}</button>
          <button type="button" className="btn-ghost" onClick={doWithdrawRating} disabled={busy}>{t.rating}</button>
          <button type="button" className="btn-ghost" onClick={resetConsent} disabled={busy}>{t.consent}</button>
        </div>

        <p className="mt-6 text-xs text-white/45">{t.guestKey}: <code>{guestId()}</code></p>
        <p className="mt-3 text-xs text-white/45">{t.emailUs}</p>
      </main>
      <Footer />
    </>
  );
}
