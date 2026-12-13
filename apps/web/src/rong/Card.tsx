// A রঙবেরঙ card: colour face with Bengali numerals, or the back.
import type { CSSProperties } from "react";
import type { RongCard } from "@game/shared";

const BN = "০১২৩৪৫৬৭৮৯";
export const COLOR_NAME: Record<string, string> = { r: "লাল", y: "হলুদ", g: "সবুজ", b: "নীল" };
const SYM = { skip: "⊘", rev: "⇄", d2: "+২", wild: "★", w4: "+৪" };
const NAME = { skip: "স্কিপ", rev: "উল্টো", d2: "+২", wild: "জাদু", w4: "জাদু +৪" };
export function label(v: RongCard["v"]) {
  if (/^\d$/.test(v)) return BN[Number(v)];
  return (SYM as Record<string, string>)[v] ?? v;
}
export function cardName(c: RongCard) {
  const what = /^\d$/.test(c.v) ? BN[Number(c.v)] : (NAME as Record<string, string>)[c.v];
  return c.c === "w" ? what : `${COLOR_NAME[c.c]} ${what}`;
}

type Props = { card?: RongCard | null; back?: boolean; className?: string; style?: CSSProperties; onClick?: () => void; small?: boolean };

export function Card({ card, back, className = "", style, onClick, small }: Props) {
  if (back || !card) {
    return (
      <div className={`rcard back ${small ? "small" : ""} ${className}`} style={style} onClick={onClick}>
        <span className="rc-back-in"><b>রঙ</b></span>
      </div>
    );
  }
  const l = label(card.v);
  return (
    <div className={`rcard c-${card.c} v-${card.v} ${small ? "small" : ""} ${className}`} style={style} onClick={onClick}>
      <span className="rc-in">
        <span className="rc-corner tl">{l}</span>
        <span className="rc-mid">
          <span className="rc-sym">{l}</span>
        </span>
        <span className="rc-corner br">{l}</span>
      </span>
    </div>
  );
}
