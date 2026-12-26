// ── لغة رسائل الـAPI ──
// الواجهة ترسل X-Lang؛ غيابها (أو العربية) يعني النص الأصلي بلا تغيير، فلا
// يتأثر أي عميل قديم. الترجمة نفسها في config/messages.js.
import { translateBody } from "../config/messages.js";

export function localizeErrors(req, res, next) {
  const lang = String(req.get("x-lang") || "ar").toLowerCase();
  if (lang.startsWith("ar")) return next();
  const json = res.json.bind(res);
  res.json = (body) => json(translateBody(body));
  next();
}
