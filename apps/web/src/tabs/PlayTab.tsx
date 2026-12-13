// Home: the games, and the games played recently.
import type { GameKind, PublicRoom } from "@game/shared";
import { recentGames } from "../recent";
import { bn } from "../bn";

type Props = { onOpen: (g: GameKind) => void; chessWaiting: number; sholoWaiting: number; rongWaiting: number; onlineCount: number; friendsOnline: number; publicRooms: PublicRoom[] };

const GAMES = [
  { id: "ludo", name: "লুডো", sub: "পারিবারিক আর সাধারণ নিয়ম", art: "🎲", cls: "g-ludo", ready: true },
  { id: "spy", name: "Who is Spy", sub: "কে গুপ্তচর? খুঁজে বের করুন", art: "🕵️", cls: "g-spy", ready: false },
  { id: "chess", name: "দাবা", sub: "আন্তর্জাতিক নিয়ম · ৫+৫", art: "♞", cls: "g-chess", ready: true },
  { id: "rong", name: "রঙবেরঙ", sub: "রং মেলানো কার্ড খেলা · ২-৬ জন", art: "🎴", cls: "g-rong", ready: true },
  { id: "sholo", name: "ষোলো গুটি", sub: "দেশি খেলা · ডিঙিয়ে খাও", art: "⚫", cls: "g-sholo", ready: true },
] as const;

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "এইমাত্র";
  if (m < 60) return `${bn(m)} মিনিট আগে`;
  const h = Math.round(m / 60);
  if (h < 24) return `${bn(h)} ঘণ্টা আগে`;
  return `${bn(Math.round(h / 24))} দিন আগে`;
}

export function PlayTab({ onOpen, chessWaiting, sholoWaiting, rongWaiting, onlineCount, friendsOnline, publicRooms }: Props) {
  const recent = recentGames().slice(0, 4);
  const waiting = publicRooms.filter((r) => !r.playing && r.players < r.settings.seats).length;
  return (
    <div className="stack page">
      <div className="hello-row">
        <span className="live"><i /> {bn(onlineCount)} জন অনলাইনে</span>
        {friendsOnline > 0 && <span className="live friends">👥 {bn(friendsOnline)} বন্ধু অনলাইনে</span>}
      </div>

      <h2 className="section-title">গেম বেছে নিন</h2>
      <div className="game-grid">
        {GAMES.map((g, i) => (
          <button key={g.id} className={`game-card ${g.cls} ${i === 0 ? "wide" : ""} ${g.ready ? "" : "soon"}`}
            onClick={() => g.ready && onOpen(g.id as GameKind)} disabled={!g.ready}>
            <span className="game-art">{g.art}</span>
            <span className="game-name">{g.name}</span>
            <span className="game-sub">{g.sub}</span>
            {g.ready
              ? <span className="play-pill">▶ খেলুন{g.id === "ludo" && waiting > 0 ? ` · ${bn(waiting)}টা খোলা রুম` : g.id === "chess" && chessWaiting > 0 ? ` · ${bn(chessWaiting)} জন অপেক্ষায়` : g.id === "sholo" && sholoWaiting > 0 ? ` · ${bn(sholoWaiting)} জন অপেক্ষায়` : g.id === "rong" && rongWaiting > 0 ? ` · ${bn(rongWaiting)}টা খোলা টেবিল` : ""}</span>
              : <span className="soon-pill">শীঘ্রই আসছে</span>}
          </button>
        ))}
        <div className="game-card more">
          <span className="game-art">✨</span>
          <span className="game-name">আরো গেম</span>
          <span className="game-sub">নতুন গেম আসছে, চোখ রাখুন!</span>
        </div>
      </div>

      <h2 className="section-title">সাম্প্রতিক খেলা</h2>
      {recent.length === 0 ? (
        <div className="empty-card">এখনো কোনো খেলা হয়নি। একটা লুডো দিয়ে শুরু করুন! 🎲</div>
      ) : (
        <div className="recent-list">
          {recent.map((r) => (
            <button key={r.at} className="recent-row" onClick={() => onOpen(r.game)}>
              <span className="recent-art">{r.game === "chess" ? "♞" : r.game === "sholo" ? "⚫" : r.game === "rong" ? "🎴" : "🎲"}</span>
              <span className="recent-info"><b>{r.game === "chess" ? "দাবা" : r.game === "sholo" ? "ষোলো গুটি" : r.game === "rong" ? "রঙবেরঙ" : "লুডো"}</b><span className="small muted">{r.detail} · {ago(r.at)}</span></span>
              <span className={`result ${r.won ? "won" : ""}`}>{r.won ? `🏆 জিতেছেন${r.coins ? ` +${bn(r.coins)}` : ""}` : r.draw ? "ড্র" : "হেরেছেন"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
