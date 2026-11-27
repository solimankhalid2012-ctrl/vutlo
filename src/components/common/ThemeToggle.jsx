import React from "react";
import { useTheme } from "../../context/ThemeContext.jsx";
import { useLang } from "../../context/LangContext.jsx";

/** أيقونات SVG محلية — بلا إيمojي ولا حزمة أيقونات جديدة. */
const SunIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
  </svg>
);

const MoonIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
);

/**
 * مبدّل ليلي/نهاري: مسار زجاجي + مقبض منزلق + أيقونة شمس/قمر.
 * الاتجاه منطقي (inset-inline-*) فيعمل بالتساوي في LTR وRTL.
 */
export default function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const { t } = useLang();
  const dark = theme === "dark";
  const stateLabel = dark ? t("theme.dark") : t("theme.light");
  const nextLabel = dark ? t("theme.toLight") : t("theme.toDark");

  return (
    <button
      type="button"
      onClick={toggle}
      role="switch"
      aria-checked={dark}
      aria-label={`${stateLabel} — ${nextLabel}`}
      title={nextLabel}
      data-state={theme}
      data-testid="theme-toggle"
      className="theme-toggle"
    >
      <span className="theme-toggle__icon theme-toggle__icon--sun" aria-hidden="true"><SunIcon size={14} /></span>
      <span className="theme-toggle__icon theme-toggle__icon--moon" aria-hidden="true"><MoonIcon size={14} /></span>
      <span className="theme-toggle__knob" aria-hidden="true">
        {dark ? <MoonIcon size={16} /> : <SunIcon size={16} />}
      </span>
    </button>
  );
}
