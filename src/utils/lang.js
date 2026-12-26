// لغة الواجهة خارج React (خدمات الشبكة والـhooks) — المصدر <html lang>،
// وهو ما يضبطه LangContext عند كل تبديل.
export const uiLang = () =>
  (typeof document !== "undefined" && document.documentElement.lang) || "ar";

/** نص عربي للواجهة العربية وإنجليزي لبقية اللغات. */
export const pick = (ar, en) => (uiLang().toLowerCase().startsWith("ar") ? ar : en);

/** يطلب من الخادم رسائل الخطأ بلغة الواجهة (server/middleware/localize.js). */
export const langHeaders = () => ({ "X-Lang": uiLang() });
