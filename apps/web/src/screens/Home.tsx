// The first screen before signing in.
import { Logo } from "../brand/Logo";
import { t } from "../i18n";
import { GoogleButton } from "./GoogleButton";

type Props = { onLogin: () => void };

const GAMES = [["🎲", t("Ludo")], ["🕵️", "Who is Spy"], ["♟️", t("Chess")], ["✨", t("More coming")]];

export function Home({ onLogin }: Props) {
  return (
    <main className="screen splash">
      <div className="splash-glow" />
      <Logo size={110} stacked />
      <p className="tagline">{t("Play with friends, chat, win coins")}</p>
      <div className="splash-games">
        {GAMES.map(([art, name]) => <div key={name}><span>{art}</span>{name}</div>)}
      </div>
      <div className="stack">
        <GoogleButton />
        <button className="btn primary big" onClick={onLogin}>{t("▶ Get started")}</button>
        <p className="muted small center">{t("🪙 100 free coins when you open an account")}</p>
      </div>
    </main>
  );
}
