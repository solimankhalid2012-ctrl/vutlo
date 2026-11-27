import React from "react";
import { Helmet } from "react-helmet-async";
import Header from "./Header.jsx";
import Footer from "./Footer.jsx";
import { useLang } from "../../context/LangContext.jsx";
import { legalContent, OPERATOR } from "../../data/legal.js";

/**
 * عارض موحّد لصفحات القانون. النصوص تأتي من src/data/legal.js
 * فلا تتكرر الصياغة بين العربية والإنجليزية ولا تخرج عن الكود.
 */
export default function LegalPage({ name }) {
  const { lang } = useLang();
  const page = legalContent(name, lang);
  const ar = lang === "ar";
  return (
    <>
      <Helmet>
        <title>{page.title} — Vutlo</title>
        <meta name="description" content={page.intro.slice(0, 155)} />
      </Helmet>
      <Header />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-3xl font-black">{page.title}</h1>
        <p className="mt-2 text-sm text-white/50">
          {ar ? "آخر تحديث: " : "Last updated: "}{OPERATOR.updated}
        </p>
        <p className="mt-4 text-sm leading-relaxed text-white/70">{page.intro}</p>
        <div className="mt-6 space-y-3">
          {page.sections.map((s, i) => (
            <section key={`${s.h}-${i}`} className="card">
              <h2 className="font-black">{s.h}</h2>
              {s.p && <p className="mt-2 text-sm leading-relaxed text-white/65">{s.p}</p>}
              {s.items && (
                <ul className="mt-2 list-disc space-y-1 pe-5 text-sm leading-relaxed text-white/65">
                  {s.items.map((item, j) => <li key={j}>{item}</li>)}
                </ul>
              )}
              {s.rows && (
                <div className="mt-3 overflow-hidden rounded-xl border border-white/10">
                  {s.rows.map(([a, b], j) => (
                    <div
                      key={j}
                      className={`grid gap-3 px-3 py-2 text-sm sm:grid-cols-2 ${j ? "border-t border-white/10" : ""}`}
                    >
                      <span className="font-bold text-white/80">{a}</span>
                      <span className="text-white/60">{b}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
        <p className="mt-6 text-xs leading-relaxed text-white/40">
          {ar
            ? "هذه النصوص مطابقة لسلوك الخدمة وليست استشارة قانونية؛ راجع مختصاً قبل النشر."
            : "These texts match service behaviour and are not legal advice; have them reviewed before launch."}
        </p>
      </main>
      <Footer />
    </>
  );
}
