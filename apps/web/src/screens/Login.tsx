import { useState, type FormEvent } from "react";
import { supabase } from "../supabase";
import { Logo } from "../brand/Logo";
import { t } from "../i18n";
import { GoogleButton } from "./GoogleButton";

type Props = { onDone: () => void; onGuest: (name: string) => void; onBack: () => void };

export function Login({ onDone, onGuest, onBack }: Props) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [guestName, setGuestName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMsg(null);
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ ok: false, text: t("Wrong email or password, or the email is not confirmed yet.") });
      else onDone();
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.origin },
      });
      if (error) setMsg({ ok: false, text: error.message });
      else if (data.session) onDone();
      else setMsg({ ok: true, text: t("Account created! We sent a link to your email. Click it, then log in.") });
    }
    setBusy(false);
  };

  return (
    <main className="screen">
      <button className="link" onClick={onBack}>{t("← Back")}</button>
      <div className="login-logo"><Logo size={56} /></div>
      <h1>{mode === "login" ? t("Log in") : t("New account")}</h1>

      {supabase ? (
        <>
          <div className="stack"><GoogleButton /></div>
          <div className="divider"><span>{t("or")}</span></div>
          <div className="tabs">
            <button className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>{t("Log in")}</button>
            <button className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>{t("Sign up")}</button>
          </div>
          <form className="stack" onSubmit={submit}>
            {mode === "signup" && (
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Your name (shown in games)")} maxLength={24} required />
            )}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" autoComplete="email" required />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("Password (at least 6 characters)")} minLength={6}
              autoComplete={mode === "login" ? "current-password" : "new-password"} required />
            <button className="btn primary big" disabled={busy}>{busy ? t("Please wait…") : mode === "login" ? t("Log in") : t("Sign up")}</button>
          </form>
        </>
      ) : (
        <p className="notice">{t("Login is not set up yet. Play as a guest for now.")}</p>
      )}
      {msg && <p className={msg.ok ? "notice" : "error"}>{msg.text}</p>}

      <div className="divider"><span>{t("or")}</span></div>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        const n = guestName.trim();
        if (!n) return;
        // A Supabase "anonymous" account lets a guest keep friends and chats on this device.
        // If that is switched off in Supabase, fall back to a plain guest (games only).
        if (supabase) {
          setBusy(true);
          const { error } = await supabase.auth.signInAnonymously({ options: { data: { display_name: n } } });
          setBusy(false);
          if (!error) return onDone();
        }
        onGuest(n);
      }}>
        <input value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder={t("Guest name")} maxLength={24} />
        <button className="btn glass" disabled={busy}>{t("Play as guest")}</button>
      </form>
    </main>
  );
}
