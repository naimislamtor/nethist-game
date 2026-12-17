import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { Home } from "./screens/Home";
import { Login } from "./screens/Login";
import { Shell } from "./Shell";
import { t } from "./i18n";

export function App() {
  const [screen, setScreen] = useState<"home" | "login">("home");
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [guestName, setGuestName] = useState<string | null>(() => sessionStorage.getItem("guestName"));

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userName = session
    ? (session.user.user_metadata?.display_name as string) || (session.user.user_metadata?.full_name as string) || (session.user.user_metadata?.name as string) || session.user.email?.split("@")[0] || "Player"
    : null;

  if (!ready) return null;
  if (userName || guestName) {
    const anon = Boolean(session?.user.is_anonymous);
    return <Shell name={userName ?? guestName!} loggedIn={!!session}
      onLogout={() => {
        if (anon && !confirm(t("If you log out, this guest profile, its friends and chats are gone for good. Log out?"))) return; supabase?.auth.signOut(); sessionStorage.removeItem("guestName"); setGuestName(null); setScreen("home"); }} />;
  }
  if (screen === "login") {
    return <Login onBack={() => setScreen("home")} onDone={() => setScreen("home")}
      onGuest={(n) => { sessionStorage.setItem("guestName", n); setGuestName(n); }} />;
  }
  return <Home onLogin={() => setScreen("login")} />;
}
