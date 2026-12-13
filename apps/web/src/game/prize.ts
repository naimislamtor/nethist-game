import { prizeSplit, type LudoSettings } from "@game/shared";
import { bn } from "../bn";
import { t } from "../i18n";

/** "Win: 1st 126, 2nd 54" */
export function prizeText(fee: number, s: LudoSettings): string {
  const seats = s.mode === "team" ? 4 : s.seats;
  const split = prizeSplit(fee, seats, s.mode);
  if (s.mode === "team") return t("Both winners get {n} each", { n: split[0] });
  return split.length === 1 ? t("Win {n} coins", { n: split[0] }) : t("1st {a}, 2nd {b} coins", { a: split[0], b: split[1] });
}
