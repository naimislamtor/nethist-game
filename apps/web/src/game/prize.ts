import { prizeSplit, type LudoSettings } from "@game/shared";
import { bn } from "../bn";

/** "জিতলে: ১ম ১২৬, ২য় ৫৪" */
export function prizeText(fee: number, s: LudoSettings): string {
  const seats = s.mode === "team" ? 4 : s.seats;
  const split = prizeSplit(fee, seats, s.mode);
  if (s.mode === "team") return `জয়ী দলের দুজন ${bn(split[0])} করে পাবে`;
  return split.length === 1 ? `জিতলে ${bn(split[0])} coin` : `১ম ${bn(split[0])}, ২য় ${bn(split[1])} coin`;
}
