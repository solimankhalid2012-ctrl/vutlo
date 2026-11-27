/**
 * تحميل خطوط Google مؤجّل حتى الموافقة: قبل الموافقة لا يخرج أي طلب إلى
 * fonts.googleapis.com، فلا يصل IP الزائر إلى طرف ثالث دون موافقته.
 */
let injected = false;

export function loadOptionalFonts() {
  if (injected || typeof document === "undefined") return;
  injected = true;
  const link = document.createElement("link");
  link.id = "vv-optional-fonts";
  link.rel = "stylesheet";
  link.href =
    "https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=Inter:wght@400;500;600;700;800&display=swap";
  document.head.appendChild(link);
}
