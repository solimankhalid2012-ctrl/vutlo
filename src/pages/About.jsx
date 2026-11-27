import React from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import Header from "../components/common/Header.jsx";
import Footer from "../components/common/Footer.jsx";
import { useLang } from "../context/LangContext.jsx";
import { siteUrl } from "../config/site.js";
import { toolsLabel } from "../config/tools.js";
import { liveFeatures } from "../data/features.js";
import { PLATFORMS } from "../utils/detectors.js";
import { OPERATOR } from "../data/legal.js";

/** من نحن — ادعاءات مطابقة للكود فقط */
export default function About() {
  const { lang, t } = useLang();
  const ar = lang === "ar";
  const SITE = siteUrl(); // لا يظهر إلا إن ضُبط VITE_SITE_URL ولا نخمّن عنواناً
  const stats = [
    [liveFeatures(lang).length, ar ? "ميزة متاحة الآن" : "features live now"],
    [PLATFORMS.length, ar ? "منصة معروفة" : "known platforms"],
    ["10", ar ? "لغات" : "languages"],
  ];
  return (
    <>
      <Helmet><title>{ar ? "من نحن" : "About"} — Vutlo</title></Helmet>
      <Header />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-3xl font-black">{ar ? "من نحن" : "About us"}</h1>
        <div className="card mt-6 space-y-4 leading-loose text-white/75">
          <p>
            {ar
              ? "Vutlo أداة تحميل فيديو: الصق رابطاً من المنصات المعروفة أو أي رابط يدعمه محرك yt-dlp، واحصل على الجودة والصيغة التي يوفّرها المصدر. لا نزيل العلامات المائية ولا نتجاوز قيود المنصات."
              : "Vutlo is a video download utility: paste a link from a known platform or any URL supported by the yt-dlp engine, and get the quality and format the source provides. We do not remove watermarks or bypass platform restrictions."}
          </p>
          <p>
            {ar
              ? "التقنيات: React + Vite + TailwindCSS للواجهة، وNode.js + yt-dlp + FFmpeg للمحرك، مع عشر لغات. المشغّل: "
              : "Stack: React + Vite + TailwindCSS frontend, Node.js + yt-dlp + FFmpeg engine, with ten languages. Operator: "}
            <strong>{OPERATOR.name}</strong>.
          </p>
          <p>{t("footer.developer")}</p>
          <p>
            {ar
              ? "نحن أداة تقنية (Utility) وليس شبكة اجتماعية. نحتفظ بسجلات التحميل والملفات المؤقتة والملفات المرفوعة للمدد الموضّحة في سياسة الخصوصية — لسنا بلا تخزين."
              : "We are a technical utility, not a social network. We keep download history, temporary files and uploads for the periods in the privacy policy - we are not storage-free."}
          </p>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          {stats.map(([v, l]) => (
            <div key={l} className="card !p-4"><div className="text-2xl font-black text-emerald">{v}</div><div className="text-xs text-white/55">{l}</div></div>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link to="/lab" className="btn-ghost">{toolsLabel(lang)}</Link>
          <Link to="/contact" className="btn-primary">{ar ? "تواصل معنا" : "Contact us"}</Link>
          <Link to="/legal" className="btn-ghost">{ar ? "المستندات القانونية" : "Legal documents"}</Link>
          {SITE && (
            <a href={SITE} target="_blank" rel="noopener noreferrer" className="btn-ghost" data-testid="about-site">
              {ar ? "الموقع الرسمي" : "Official website"}
            </a>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
