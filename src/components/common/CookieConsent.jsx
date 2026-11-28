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
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-2xl rounded-2xl border border-white/15 bg-void-50/95 p-4 text-sm shadow-2xl backdrop-blur"
    >
      <p className="font-black">
        {ar ? "اختر ما تسمح به" : "Choose what you allow"}
      </p>
      <p className="mt-1 leading-relaxed text-white/65">
        {ar
          ? "التخزين الضروري لتشغيل الموقع وتذكّر اللغة والجلسة يعمل دائماً. الخطوط وتقارير الأخطاء اختيارية، ولن تُفعَّل إلا إن وافقت."
          : "Storage needed to run the site (language and session) is always on. Fonts and error reports are optional and stay off unless you agree."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-primary !py-2" onClick={() => decide("all")}>
          {ar ? "قبول الكل" : "Accept all"}
        </button>
        <button type="button" className="btn-ghost !py-2" onClick={() => decide("essential")}>
          {ar ? "الضروري فقط" : "Essential only"}
        </button>
        <Link to="/cookies" className="text-xs font-bold text-emerald hover:underline">
          {ar ? "سياسة الكوكيز" : "Cookie policy"}
        </Link>
      </div>
    </div>
  );
}
