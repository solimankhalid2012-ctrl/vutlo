import { useEffect, useState } from "react";

const BASE = import.meta.env.VITE_API_URL || "";
/** خادم نائم قد يحتاج دقيقة: لا نؤخر التنبيه حتى يستيقظ. */
const DECIDE_AFTER_MS = 2500;

/**
 * هل الخادم المساعد (npm run home) متصل؟ به يعمل يوتيوب، وبدونه يحجبه.
 * @returns {boolean|null} null قبل أن نعرف ⇒ لا يومض التنبيه عند من لا يحتاجه
 */
export default function useHelperStatus() {
  const [online, setOnline] = useState(null);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => { if (alive) setOnline((v) => v ?? false); }, DECIDE_AFTER_MS);
    (async () => {
      try {
        const text = await (await fetch(`${BASE}/api/health`)).text();
        if (alive) setOnline(JSON.parse(text).home === true);
      } catch {
        if (alive) setOnline(false);
      }
    })();
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  return online;
}
