import React from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import Header from "../components/common/Header.jsx";
import Footer from "../components/common/Footer.jsx";
import { useLang } from "../context/LangContext.jsx";

/** صفحة 404 حقيقية بدل إعادة توجيه صامتة إلى الرئيسية (UX-10/BUG-05). */
export default function NotFound() {
  const { lang } = useLang();
  const ar = lang === "ar";
  return (
    <>
      <Helmet><title>{ar ? "الصفحة غير موجودة" : "Page not found"} — Vutlo</title><meta name="robots" content="noindex" /></Helmet>
      <Header />
      <main className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
        <p className="text-6xl font-black text-mint">404</p>
        <h1 className="mt-3 text-2xl font-black">{ar ? "الصفحة غير موجودة" : "Page not found"}</h1>
        <p className="mt-2 text-sm text-white/55">
          {ar ? "ربما تغيّر الرابط أو كُتب بشكل مختلف. يمكنك العودة للرئيسية." : "The link may have changed or was mistyped. You can return home."}
        </p>
        <Link to="/" className="btn-primary mt-5">{ar ? "العودة للرئيسية" : "Back home"}</Link>
      </main>
      <Footer />
    </>
  );
}
