import React from "react";
import { useLang } from "../../context/LangContext.jsx";
import useHelperStatus from "../../hooks/useHelperStatus.js";
import Icon from "../ui/Icon.jsx";

/**
 * تنبيه صريح قبل المحاولة لا بعد فشلها: يوتيوب لا يعمل من خادم الموقع، ولماذا،
 * وما الذي يعمل. يختفي وحده حين يتصل الخادم المساعد فيعمل يوتيوب فعلاً.
 */
export default function YoutubeNotice() {
  const { t } = useLang();
  if (useHelperStatus() !== false) return null;

  return (
    <aside role="note" className="notice-warn mb-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-start text-sm" data-testid="youtube-notice">
      <Icon name="alert" size={20} className="mt-0.5" />
      <div className="min-w-0 leading-relaxed">
        <p className="font-black">{t("notice.youtubeTitle")}</p>
        <p className="mt-1 opacity-90">{t("notice.youtubeWhy")}</p>
        <p className="mt-1 opacity-90">{t("notice.youtubeWorks")}</p>
      </div>
    </aside>
  );
}
