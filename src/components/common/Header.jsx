import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useLang } from "../../context/LangContext.jsx";
import { siteUrl } from "../../config/site.js";
import { toolsLabel, TOOLS_EMOJI } from "../../config/tools.js";
import { Logo } from "./Logo.jsx";
import LanguageMenu from "./LanguageMenu.jsx";
import ThemeToggle from "./ThemeToggle.jsx";

/** أيقونة «فتح في تبويب جديد» — لا كوكب: كوكب قائمة اللغات مجاورها */
const ExternalLink = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <polyline points="15 3 21 3 21 9" />
    <line x1="10" y1="14" x2="21" y2="3" />
  </svg>
);

export default function Header() {
  const { t, lang } = useLang();
  const ar = lang === "ar";
  const { pathname } = useLocation();
  const NAV_ITEMS = [
    { path: "", key: "nav.home" },
    { path: "/features", key: "nav.features" },
    { path: "/lab", label: toolsLabel(lang), emoji: TOOLS_EMOJI },
    { path: "/blog", key: "nav.blog" },
  ];
  const isActive = (path) => (path === "" ? pathname === "/" : pathname.startsWith(path));
  const SITE = siteUrl();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  //كان يبقى مفتوحاً عند تغيير المسار (فارغاً) ولا يُغلق بالـEscape ولا بالنقر خارجه
  useEffect(() => { setMobileOpen(false); }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e) => { if (e.key === "Escape") setMobileOpen(false); };
    const onDown = (e) => {
      // نقفل فقط عند النقر خارج الترويسة (nav sticky)، لا على أي نقرة داخلها
      if (e.target instanceof Node && !e.target.closest("header")) setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [mobileOpen]);

  //يقفل التمرير خلف القائمة المفتوحة (iOS/Android)
  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [mobileOpen]);

  return (
    <header className={`sticky top-0 z-50 transition-all duration-300 ${scrolled ? "bg-void/95 backdrop-blur-2xl border-b border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.4)]" : "bg-void/80 backdrop-blur-xl"}`}>
      <nav className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2.5" aria-label="Vutlo Home">
            <Logo size={36} animated />
            <span className="hidden sm:block text-xl font-black tracking-tight">
              Video<span className="text-emerald">Vault</span>
              <span className="ml-1.5 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-extrabold text-gold uppercase tracking-wider">Pro</span>
            </span>
          </Link>

          {/* Desktop Nav — رابط نشط بوسادة ناعمة + خط سفلي متدرّج ينمو */}
          <div className="hidden lg:flex lg:items-center lg:gap-1">
            {NAV_ITEMS.map(({ path, key, label, emoji }) => {
              const active = isActive(path);
              return (
                <Link
                  key={path || "/"}
                  to={path || "/"}
                  aria-current={active ? "page" : undefined}
                  className={`group relative px-3.5 py-2 rounded-xl text-sm font-bold transition-all duration-200 ${
                    active
                      ? "bg-emerald/15 text-emerald shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  {emoji ? `${emoji} ` : ""}{label ?? t(key)}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-3 -bottom-[3px] h-[2px] rounded-full bg-gradient-to-r from-emerald/0 via-emerald to-emerald/0 transition-all duration-300 origin-center ${
                      active
                        ? "scale-x-100 opacity-100"
                        : "scale-x-0 opacity-0 group-hover:scale-x-100 group-hover:opacity-100"
                    }`}
                  />
                </Link>
              );
            })}
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-2">
            {/* رابط الموقع الرسمي — أيقونة فقط تفتح تبويباً جديداً.
                تظهر إن ضُبط VITE_SITE_URL بـ https فقط (src/config/site.js). */}
            {SITE && (
              <a
                href={SITE}
                target="_blank"
                rel="noopener noreferrer"
                title={ar ? "الموقع الرسمي" : "Official website"}
                aria-label={ar ? "الموقع الرسمي (تبويب جديد)" : "Official website (new tab)"}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/70 transition-all hover:border-emerald/50 hover:bg-emerald/10 hover:text-emerald"
                data-testid="header-site"
              >
                <ExternalLink />
              </a>
            )}

            {/* اللغة — قائمة أزرار بدل <select> (لا تقبل تنسيق الموقع ولا
                تُفتح بالـEscape ولا تُغلق بالنقر خارجها) */}
            <LanguageMenu variant="solid" alignEnd />

            {/* مبدّل الوضع — مكوّن مستقل بحالات hover/focus واتجاه RTL صحيح */}
            <ThemeToggle />

            {/* لا يوجد دخول للجمهور: رابط واحد إلى حقوق بيانات الضيف */}
            <div className="hidden items-center gap-2 lg:flex">
              <Link to="/my-data" className="btn-ghost-sm">{t("nav.myData")}</Link>
            </div>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden p-2 rounded-xl border border-white/10 bg-white/5 text-white/70 hover:border-emerald/50 hover:bg-emerald/10 hover:text-emerald transition-all"
              aria-label="Menu"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {mobileOpen ? <path d="M6 18L18 6M6 6l12 12"/> : <path d="M3 12h18M3 6h18M3 18h18"/>}
              </svg>
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="lg:hidden overflow-hidden border-t border-white/10 pt-4 pb-6"
            >
              <div className="flex flex-col gap-2">
                {NAV_ITEMS.map(({ path, key, label, emoji }, i) => (
                  <Link
                    key={path || "/"}
                    to={path || "/"}
                    onClick={() => setMobileOpen(false)}
                    style={{ animationDelay: `${i * 40}ms` }}
                    className={`px-3 py-3 rounded-xl text-base font-bold animate-fade-down transition-colors ${
                      isActive(path)
                        ? "bg-emerald/15 text-emerald"
                        : "text-white/70 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    {emoji ? `${emoji} ` : ""}{label ?? t(key)}
                  </Link>
                ))}
                {/* رابط بيانات الضيف متاح على الجوال كما على سطح المكتب */}
                <div className="mt-2 flex flex-col gap-2 border-t border-white/10 pt-3">
                  <Link to="/my-data" onClick={() => setMobileOpen(false)} className="px-3 py-3 rounded-xl text-base font-bold text-white/80 hover:bg-white/5">
                    {t("nav.myData")}
                  </Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>
    </header>
  );
}