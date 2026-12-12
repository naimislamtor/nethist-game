import { useState, type FormEvent } from "react";
import { supabase } from "../supabase";
import { Logo } from "../brand/Logo";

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
      if (error) setMsg({ ok: false, text: "Email বা password ভুল, অথবা email এখনো confirm করা হয়নি।" });
      else onDone();
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.origin },
      });
      if (error) setMsg({ ok: false, text: error.message });
      else if (data.session) onDone();
      else setMsg({ ok: true, text: "অ্যাকাউন্ট তৈরি হয়েছে! আপনার email-এ একটা link গেছে, সেটায় ক্লিক করে তারপর লগইন করুন।" });
    }
    setBusy(false);
  };

  return (
    <main className="screen">
      <button className="link" onClick={onBack}>← ফিরে যান</button>
      <div className="login-logo"><Logo size={56} /></div>
      <h1>{mode === "login" ? "লগইন" : "নতুন অ্যাকাউন্ট"}</h1>

      {supabase ? (
        <>
          <div className="tabs">
            <button className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>লগইন</button>
            <button className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>অ্যাকাউন্ট খুলুন</button>
          </div>
          <form className="stack" onSubmit={submit}>
            {mode === "signup" && (
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="আপনার নাম (খেলায় দেখাবে)" maxLength={24} required />
            )}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" autoComplete="email" required />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (কমপক্ষে ৬ অক্ষর)" minLength={6}
              autoComplete={mode === "login" ? "current-password" : "new-password"} required />
            <button className="btn primary big" disabled={busy}>{busy ? "অপেক্ষা করুন…" : mode === "login" ? "লগইন" : "অ্যাকাউন্ট খুলুন"}</button>
          </form>
        </>
      ) : (
        <p className="notice">লগইন এখনো চালু হয়নি (Supabase যুক্ত করা বাকি)। আপাতত Guest হিসেবে খেলুন।</p>
      )}
      {msg && <p className={msg.ok ? "notice" : "error"}>{msg.text}</p>}

      <div className="divider"><span>অথবা</span></div>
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
        <input value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Guest নাম" maxLength={24} />
        <button className="btn glass" disabled={busy}>Guest হিসেবে খেলুন</button>
      </form>
    </main>
  );
}
