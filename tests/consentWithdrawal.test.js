/**
 * SEC-05: سحب الموافقة يمسح الكوكي الاختياري (vv-lang) الذي كان يبقى
 * بعد حذف vv-consent ويغيّر اتجاه الصفحة من index.html بلا موافقة.
 */
import { describe, it, expect } from "vitest";
import { saveConsent, withdrawConsent, hasOptionalConsent, CONSENT_KEY } from "../src/utils/consent.js";

describe("سحب الموافقة الاختيارية", () => {
  it("يحذف vv-lang ويوقف الإبلاغ الاختياري", () => {
    document.cookie = "vv-lang=ar; path=/; SameSite=Lax";
    saveConsent("all");
    expect(hasOptionalConsent()).toBe(true);
    expect(document.cookie).toContain("vv-lang=ar");

    withdrawConsent();

    expect(hasOptionalConsent()).toBe(false);
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(document.cookie).not.toContain("vv-lang=");
  });
});
