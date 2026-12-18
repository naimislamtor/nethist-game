import { useState } from "react";
import { supabase } from "../supabase";
import { Logo } from "../brand/Logo";
import { t } from "../i18n";
import { GoogleButton } from "./GoogleButton";

type Props = { onDone: () => void; onGuest: (name: string) => void; onBack: () => void };

export function Login({ onDone, onGuest, onBack }: Props) {
  // Login is Google only (email + password was removed). Guests can still play without an account.
  const [guestName, setGuestName] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <main className="screen">
      <button className="link" onClick={onBack}>{t("← Back")}</button>
      <div className="login-logo"><Logo size={56} /></div>
      <h1>{t("Log in")}</h1>

      {supabase ? (
        <div className="stack"><GoogleButton /></div>
      ) : (
        <p className="notice">{t("Login is not set up yet. Play as a guest for now.")}</p>
      )}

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
