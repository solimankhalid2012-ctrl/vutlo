import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useLang } from "../../context/LangContext.jsx";
import { consentChoice, saveConsent } from "../../utils/consent.js";

/**
 * شريط موافقة صريح: الضروري يعمل دائماً، والخطوط/تقارير الأخطاء لا تُفعَّل
 * إلا باختيار «قبول الكل». لا يوجد رفض مخفي ولا مربع محدد مسبقاً.
 */
export default function CookieConsent() {
  const { lang } = useLang();
  const ar = lang === "ar";
  const [choice, setChoice] = useState(() => consentChoice());

  if (choice) return null;

  const decide = (value) => {
    setChoice(saveConsent(value));
  };

  return (
    <div
      role="region"
      aria-live="polite"
      aria-label={ar ? "اختيار الخصوصية" : "Privacy choice"}
      /* شريط منخفض لا نافذة: كان يغطي خانة الرابط وزر التحليل في أول زيارة */
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-5xl rounded-2xl border border-white/15 bg-void-50/95 px-4 py-2.5 text-xs shadow-2xl backdrop-blur md:flex md:items-center md:gap-4"
    >
      <p className="leading-relaxed text-white/65 md:flex-1">
        <span className="font-black text-white">{ar ? "اختر ما تسمح به: " : "Choose what you allow: "}</span>
        {ar
          ? "التخزين الضروري لتشغيل الموقع وتذكّر اللغة والجلسة يعمل دائماً. الخطوط وتقارير الأخطاء اختيارية، ولن تُفعَّل إلا إن وافقت."
          : "Storage needed to run the site (language and session) is always on. Fonts and error reports are optional and stay off unless you agree."}
      </p>
      <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 md:mt-0">
        <button type="button" className="btn-primary !px-4 !py-2 text-xs" onClick={() => decide("all")}>
          {ar ? "قبول الكل" : "Accept all"}
        </button>
        <button type="button" className="btn-ghost !px-4 !py-2 text-xs" onClick={() => decide("essential")}>
          {ar ? "الضروري فقط" : "Essential only"}
        </button>
        <Link to="/cookies" className="text-xs font-bold text-emerald hover:underline">
          {ar ? "سياسة الكوكيز" : "Cookie policy"}
        </Link>
      </div>
    </div>
  );
}
