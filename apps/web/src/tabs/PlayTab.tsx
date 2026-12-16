// Home: the games, and the games played recently.
import type { GameKind, PublicRoom } from "@game/shared";
import type { Tab } from "../Shell";
import { recentGames } from "../recent";
import { Card } from "../rong/Card";
import { bn } from "../bn";
import { lang, t } from "../i18n";

type Props = { onTab: (t: Tab) => void; onOpen: (g: GameKind) => void; chessWaiting: number; sholoWaiting: number; rongWaiting: number; spyWaiting: number; onlineCount: number; friendsOnline: number; publicRooms: PublicRoom[] };

// Banners, in the order they show: wide ones first, then two per row.
const GAMES = [
  { id: "spy", name: "Who is Spy", art: "🕵️", cls: "gb-teal", wide: true, hot: true, ready: true },
  { id: "ludo", name: t("Ludo"), art: "🎲", cls: "gb-blue", wide: true, hot: true, ready: true },
  { id: "rong", name: t("Rongberong"), art: "🎴", cls: "gb-purple", wide: true, hot: true, ready: true },
  { id: "chess", name: t("Chess"), art: "♞", cls: "gb-brown", wide: false, hot: false, ready: true },
  { id: "sholo", name: t("Sholo Guti"), art: "⚫", cls: "gb-pink", wide: false, hot: true, ready: true },
  { id: "more", name: t("More games"), art: "✨", cls: "gb-green", wide: true, hot: false, ready: false },
] as const;
const ART: Record<string, string> = { ludo: "🎲", chess: "♞", sholo: "⚫", rong: "🎴", spy: "🕵️" };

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

export function PlayTab({ onTab, onOpen, chessWaiting, sholoWaiting, rongWaiting, spyWaiting, onlineCount, friendsOnline, publicRooms }: Props) {
  const all = recentGames();
  const recent = all.slice(0, 4);
  const played = [...new Set(all.map((r) => r.game))].slice(0, 4);
  const waiting = publicRooms.filter((r) => !r.playing && r.players < r.settings.seats).length;
  const open: Record<string, number> = { ludo: waiting, chess: chessWaiting, sholo: sholoWaiting, rong: rongWaiting, spy: spyWaiting };
  const name = (g: string) => (g === "spy" ? "Who is Spy" : g === "chess" ? t("Chess") : g === "sholo" ? t("Sholo Guti") : g === "rong" ? t("Rongberong") : t("Ludo"));
  return (
    <div className="stack page home-page">
      <div className="quick-row">
        <button className="quick soon" disabled><span className="q-ic q-rank">🏆</span><span>{t("Ranking")}</span><i className="q-soon">{t("Soon")}</i></button>
        <button className="quick" onClick={() => onTab("task")}><span className="q-ic q-task">📋</span><span>{t("Tasks")}</span></button>
        <button className="quick" onClick={() => onTab("chat")}><span className="q-ic q-friends">👥</span><span>{t("Friends")}</span>{friendsOnline > 0 && <i className="q-dot">{bn(friendsOnline)}</i>}</button>
      </div>

      <div className="hello-row">
        <span className="live"><i /> {t("{n} online", { n: onlineCount })}</span>
        {played.length > 0 && <span className="recent-label">{t("Recently played:")}</span>}
        {played.map((g) => <button key={g} className="recent-chip" onClick={() => onOpen(g)}><span>{ART[g]}</span>{name(g)}</button>)}
      </div>

      <div className="banner-grid">
        {GAMES.map((g, i) => (
          <button key={g.id} className={`gb ${g.cls} ${g.wide ? "wide" : ""} ${g.ready ? "" : "soon"}`} style={{ animationDelay: `${i * 0.06}s` }}
            onClick={() => g.ready && onOpen(g.id as GameKind)} disabled={!g.ready}>
            <span className="gb-frame"><span className="gb-in">
              <i className="gb-bub b1" /><i className="gb-bub b2" /><i className="gb-spark" />
              <span className="gb-name">{g.name}</span>
              {g.ready && open[g.id] > 0 && <span className="gb-live">● {g.id === "ludo" || g.id === "rong" ? t("{n} open tables", { n: open[g.id] }) : t("{n} waiting", { n: open[g.id] })}</span>}
              {!g.ready && <span className="gb-live soon">{g.id === "more" ? t("On the way") : t("Coming soon")}</span>}
              {g.id === "rong" ? (
                <span className="gb-art gb-cards"><Card card={{ id: 1, c: "r", v: "7" }} small /><Card card={{ id: 2, c: "w", v: "w4" }} small /><Card card={{ id: 3, c: "b", v: "rev" }} small /></span>
              ) : g.id === "sholo" ? (
                <span className="gb-art gb-marbles"><i className="m-red" /><i className="m-black" /></span>
              ) : g.id === "chess" ? (
                <span className="gb-art gb-knight">♞</span>
              ) : <span className="gb-art">{g.art}</span>}
            </span></span>
            {g.hot && <span className="gb-hot">HOT</span>}
          </button>
        ))}
      </div>

      <h2 className="section-title">{t("Recent games")}</h2>
      {recent.length === 0 ? (
        <div className="empty-card">{t("No games yet. Start with a game of Ludo! 🎲")}</div>
      ) : (
        <div className="recent-list">
          {recent.map((r) => (
            <button key={r.at} className="recent-row" onClick={() => onOpen(r.game)}>
              <span className="recent-art">{ART[r.game] ?? "🎲"}</span>
              <span className="recent-info"><b>{name(r.game)}</b><span className="small muted">{oldDetail(r.detail)} · {ago(r.at)}</span></span>
              <span className={`result ${r.won ? "won" : ""}`}>{r.won ? `${t("🏆 Won")}${r.coins ? ` +${bn(r.coins)}` : ""}` : r.draw ? t("Draw") : t("Lost")}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
