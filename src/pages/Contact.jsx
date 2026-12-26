import React, { useState } from "react";
import { Helmet } from "react-helmet-async";
import Header from "../components/common/Header.jsx";
import Footer from "../components/common/Footer.jsx";
import { useLang } from "../context/LangContext.jsx";
import { postContact } from "../services/api.js";

/** تواصل — نموذج حقيقي POST /api/contact بلا وعود دعم غير مؤكدة. */
export default function Contact() {
  const { lang } = useLang();
  const ar = lang === "ar";
  const [f, setF] = useState({ name: "", email: "", message: "" });
  const [state, setState] = useState("idle"); // idle|sending|done|error
  const [msg, setMsg] = useState("");

  const submit = async (e) => {
    e.preventDefault(); setState("sending"); setMsg("");
    try {
      await postContact(f);
      setState("done"); setMsg(ar ? "وصلت رسالتك." : "Message received.");
      setF({ name: "", email: "", message: "" });
    } catch (err) { setState("error"); setMsg(err.message); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <Helmet><title>{ar ? "تواصل معنا" : "Contact"} — Vutlo</title></Helmet>
      <Header />
      <main className="mx-auto max-w-xl px-4 py-10">
        <h1 className="text-3xl font-black">{ar ? "تواصل معنا" : "Contact us"}</h1>
        <form onSubmit={submit} className="card mt-6 space-y-2">
          <label htmlFor="contact-name" className="block text-sm font-bold text-white/70">{ar ? "الاسم" : "Name"}</label>
          <input id="contact-name" value={f.name} onChange={set("name")} placeholder={ar ? "الاسم" : "Name"} className="input-smart" />
          <label htmlFor="contact-email" className="block text-sm font-bold text-white/70">{ar ? "البريد الإلكتروني" : "Email"}</label>
          <input id="contact-email" type="email" value={f.email} onChange={set("email")} required placeholder={ar ? "البريد الإلكتروني" : "Email"} dir="ltr" className="input-smart text-left" />
          <label htmlFor="contact-message" className="block text-sm font-bold text-white/70">{ar ? "رسالتك" : "Message"}</label>
          <textarea id="contact-message" value={f.message} onChange={set("message")} required minLength={5} maxLength={4000} placeholder={ar ? "رسالتك…" : "Your message…"} rows={5} className="input-smart" />
          {msg && <p role="status" className={`text-sm ${state === "done" ? "text-mint" : "text-red-300"}`}>{msg}</p>}
          <button disabled={state === "sending"} className="btn-primary w-full">{state === "sending" ? "…" : ar ? "إرسال" : "Send"}</button>
        </form>
      </main>
      <Footer />
    </>
  );
}
