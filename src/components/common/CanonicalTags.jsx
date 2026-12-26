import React from "react";
import { Helmet } from "react-helmet-async";
import { CANONICAL_ORIGIN } from "../../config/site.js";
import { useLang } from "../../context/LangContext.jsx";

/** صفحات خاصة بالزائر أو بالإدارة: لا قيمة لها في نتائج البحث */
const PRIVATE = /^\/(admin|history|my-data)(\/|$)/;

/**
 * الرابط المعياري لكل صفحة على حدة.
 *
 * كان index.html يعلن canonical ثابتاً نحو "/" في كل المسارات، فيخبر محركات
 * البحث أن الميزات والمدونة وكل مقال نسخ مكررة من الرئيسية ⇒ لا تُفهرس رغم
 * وجودها في sitemap.xml. الوسوم الأصلية تحمل data-rh فيستبدلها Helmet هنا.
 */
export default function CanonicalTags({ pathname }) {
  const { t } = useLang();
  const path = pathname.replace(/\/+$/, "") || "/";
  const url = `${CANONICAL_ORIGIN}${path}`;
  return (
    <Helmet>
      {/* وصف احتياطي: الصفحة التي تعرّف وصفها تستبدله */}
      <meta name="description" content={t("seo.homeDesc")} />
      <link rel="canonical" href={url} />
      <meta property="og:url" content={url} />
      {PRIVATE.test(path) && <meta name="robots" content="noindex" />}
    </Helmet>
  );
}
