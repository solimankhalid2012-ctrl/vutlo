/** إدارة الموافقة على التخزين الاختياري. لا تُرسل الموافقة إلى أي طرف ثالث. */
export const CONSENT_KEY = "vv-consent";

export function consentChoice() {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "all" || v === "essential" ? v : null;
  } catch {
    return null;
  }
}

export const hasOptionalConsent = () => consentChoice() === "all";

export function saveConsent(choice) {
  const value = choice === "all" ? "all" : "essential";
  try { localStorage.setItem(CONSENT_KEY, value); } catch { /* وضع خصوصية */ }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("vv-consent", { detail: value }));
  }
  return value;
}

/** SEC-05: سحب الموافقة يجب أن يمسح الكوكي الاختياري أيضاً، وإلا ظلّ
 *  index.html يقرأvv-lang بعد الحذف ويغيّر اتجاه الصفحة بلا موافقة. */
export function withdrawConsent() {
  try { localStorage.removeItem(CONSENT_KEY); } catch { /* وضع خصوصية */ }
  if (typeof document !== "undefined") {
    document.cookie = "vv-lang=; path=/; max-age=0; SameSite=Lax";
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("vv-consent", { detail: "essential" }));
  }
}
