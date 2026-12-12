// The first screen before signing in.
import { Logo } from "../brand/Logo";

type Props = { onLogin: () => void };

const GAMES = [["🎲", "লুডো"], ["🕵️", "Who is Spy"], ["♟️", "দাবা"], ["✨", "আরো আসছে"]];

export function Home({ onLogin }: Props) {
  return (
    <main className="screen splash">
      <div className="splash-glow" />
      <Logo size={110} stacked />
      <p className="tagline">বন্ধুদের সাথে খেলুন, চ্যাট করুন, coin জিতুন</p>
      <div className="splash-games">
        {GAMES.map(([art, name]) => <div key={name}><span>{art}</span>{name}</div>)}
      </div>
      <div className="stack">
        <button className="btn primary big" onClick={onLogin}>▶ শুরু করুন</button>
        <p className="muted small center">নতুন account খুললেই 🪙 ১০০ coin উপহার</p>
      </div>
    </main>
  );
}
