import React from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import Header from "../components/common/Header.jsx";
import Footer from "../components/common/Footer.jsx";
import { useLang } from "../context/LangContext.jsx";
import { OPERATOR } from "../data/legal.js";

/** فهرس المستندات القانونية — نقطة دخول واحدة */
export default function Legal() {
  const { lang } = useLang();
  const ar = lang === "ar";
  const links = [
    ["privacy", ar ? "سياسة الخصوصية" : "Privacy policy"],
    ["terms", ar ? "الشروط والأحكام" : "Terms of service"],
    ["cookies", ar ? "سياسة الكوكيز والتخزين" : "Cookie & storage policy"],
    ["dmca", ar ? "إشعار حقوق النشر" : "Copyright notice (DMCA)"],
    ["my-data", ar ? "إدارة بياناتك وحقوقك" : "Your data & rights"],
  ];
  return (
    <>
      <Helmet><title>{ar ? "المستندات القانونية" : "Legal documents"} — Vutlo</title></Helmet>
      <Header />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-3xl font-black">{ar ? "المستندات القانونية" : "Legal documents"}</h1>
        <div className="card mt-6 space-y-2">
          <p className="text-sm text-white/65">
            {ar ? "المشغّل: " : "Operator: "}{OPERATOR.name}
          </p>
          <p className="text-sm text-white/65">
            {ar ? "التواصل: " : "Contact: "}{OPERATOR.email}
          </p>
          <p className="mt-2 text-xs text-white/45">
            {ar
              ? "هذه نصوص تشغيلية وليست استشارة قانونية؛ تُراجَع مع مختص قبل النشر العام."
              : "These are operational texts, not legal advice; have them reviewed by counsel before public launch."}
          </p>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {links.map(([to, label]) => (
            <Link key={to} to={`/${to}`} className="card font-bold hover:border-emerald/50">{label}</Link>
          ))}
        </div>
      </main>
      <Footer />
    </>
  );
}
