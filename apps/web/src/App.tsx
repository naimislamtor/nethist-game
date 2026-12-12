import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { Home } from "./screens/Home";
import { Login } from "./screens/Login";
import { Lobby } from "./screens/Lobby";

type Screen = "home" | "login" | "lobby";

export function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [session, setSession] = useState<Session | null>(null);
  const [guestName, setGuestName] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userName = session
    ? (session.user.user_metadata?.display_name as string) || session.user.email?.split("@")[0] || "Player"
    : null;

  if (screen === "login") {
    return <Login onBack={() => setScreen("home")} onDone={() => setScreen("home")}
      onGuest={(n) => { setGuestName(n); setScreen("lobby"); }} />;
  }
  if (screen === "lobby" && (userName || guestName)) {
    return <Lobby name={userName ?? guestName!} loggedIn={!!session} onLeave={() => setScreen("home")} />;
  }
  return <Home userName={userName}
    onPlay={() => setScreen(userName || guestName ? "lobby" : "login")}
    onLogin={() => setScreen("login")}
    onLogout={() => { supabase?.auth.signOut(); setGuestName(null); }} />;
}
