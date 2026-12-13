// Home: the games, and the games played recently.
import type { GameKind, PublicRoom } from "@game/shared";
import { recentGames } from "../recent";
import { bn } from "../bn";
import { lang, t } from "../i18n";

type Props = { onOpen: (g: GameKind) => void; chessWaiting: number; sholoWaiting: number; rongWaiting: number; onlineCount: number; friendsOnline: number; publicRooms: PublicRoom[] };

const GAMES = [
  { id: "ludo", name: t("Ludo"), sub: t("Family and classic rules"), art: "🎲", cls: "g-ludo", ready: true },
  { id: "spy", name: "Who is Spy", sub: t("Who is the spy? Find out!"), art: "🕵️", cls: "g-spy", ready: false },
  { id: "chess", name: t("Chess"), sub: t("International rules · 5+5"), art: "♞", cls: "g-chess", ready: true },
  { id: "rong", name: t("Rongberong"), sub: t("Colour-matching card game · 2-6 players"), art: "🎴", cls: "g-rong", ready: true },
  { id: "sholo", name: t("Sholo Guti"), sub: t("Classic Bangladeshi game · jump to capture"), art: "⚫", cls: "g-sholo", ready: true },
] as const;

/** Games saved before the app went English have a Bangla note; show it in the current language. */
function oldDetail(d: string) {
  if (lang === "bn" || !/[\u0980-\u09FF]/.test(d)) return d;
  return d
    .replace(/(.+)-এর সাথে/, (_m, name: string) => t("vs {name}", { name }))
    .replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c)))
    .replace(/(\d+) জন/, (_m, n: string) => t("{n} players", { n }))
    .replace("জোড়ায়", t("Teams")).replace("পারিবারিক", t("Family")).replace("সাধারণ", t("Classic"))
    .replace("দাবা", t("Chess")).replace("ষোলো গুটি", t("Sholo Guti"));
}

function ago(at: number) {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return t("just now");
  if (m < 60) return t("{n} min ago", { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return t("{n} h ago", { n: h });
  return t("{n} d ago", { n: Math.round(h / 24) });
}

export function PlayTab({ onOpen, chessWaiting, sholoWaiting, rongWaiting, onlineCount, friendsOnline, publicRooms }: Props) {
  const recent = recentGames().slice(0, 4);
  const waiting = publicRooms.filter((r) => !r.playing && r.players < r.settings.seats).length;
  return (
    <div className="stack page">
      <div className="hello-row">
        <span className="live"><i /> {t("{n} online", { n: onlineCount })}</span>
        {friendsOnline > 0 && <span className="live friends">👥 {t("{n} friends online", { n: friendsOnline })}</span>}
      </div>

      <h2 className="section-title">{t("Pick a game")}</h2>
      <div className="game-grid">
        {GAMES.map((g, i) => (
          <button key={g.id} className={`game-card ${g.cls} ${i === 0 ? "wide" : ""} ${g.ready ? "" : "soon"}`}
            onClick={() => g.ready && onOpen(g.id as GameKind)} disabled={!g.ready}>
            <span className="game-art">{g.art}</span>
            <span className="game-name">{g.name}</span>
            <span className="game-sub">{g.sub}</span>
            {g.ready
              ? <span className="play-pill">{t("▶ Play")}{g.id === "ludo" && waiting > 0 ? ` · ${t("{n} open rooms", { n: waiting })}` : g.id === "chess" && chessWaiting > 0 ? ` · ${t("{n} waiting", { n: chessWaiting })}` : g.id === "sholo" && sholoWaiting > 0 ? ` · ${t("{n} waiting", { n: sholoWaiting })}` : g.id === "rong" && rongWaiting > 0 ? ` · ${t("{n} open tables", { n: rongWaiting })}` : ""}</span>
              : <span className="soon-pill">{t("Coming soon")}</span>}
          </button>
        ))}
        <div className="game-card more">
          <span className="game-art">✨</span>
          <span className="game-name">{t("More games")}</span>
          <span className="game-sub">{t("New games are on the way!")}</span>
        </div>
      </div>

      <h2 className="section-title">{t("Recent games")}</h2>
      {recent.length === 0 ? (
        <div className="empty-card">{t("No games yet. Start with a game of Ludo! 🎲")}</div>
      ) : (
        <div className="recent-list">
          {recent.map((r) => (
            <button key={r.at} className="recent-row" onClick={() => onOpen(r.game)}>
              <span className="recent-art">{r.game === "chess" ? "♞" : r.game === "sholo" ? "⚫" : r.game === "rong" ? "🎴" : "🎲"}</span>
              <span className="recent-info"><b>{r.game === "chess" ? t("Chess") : r.game === "sholo" ? t("Sholo Guti") : r.game === "rong" ? t("Rongberong") : t("Ludo")}</b><span className="small muted">{oldDetail(r.detail)} · {ago(r.at)}</span></span>
              <span className={`result ${r.won ? "won" : ""}`}>{r.won ? `${t("🏆 Won")}${r.coins ? ` +${bn(r.coins)}` : ""}` : r.draw ? t("Draw") : t("Lost")}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
