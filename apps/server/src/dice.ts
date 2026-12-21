// The Ludo dice. Fair random numbers from the server, plus one house rule that is the same for
// every seat (players and bots): nobody waits longer than 4 or 5 rolls for a six. Which of the
// two is picked at random each time. The count stays on the server and is never sent to the
// app, so nobody can see a six coming.
import { randomInt } from "node:crypto";

type Wait = { since: number; limit: number };
export type Rand = (min: number, max: number) => number;

export class SixWatch {
  private games = new WeakMap<object, Map<number, Wait>>();
  constructor(private rand: Rand = randomInt) {}

  /** The next roll (1..6) for this seat of this game. */
  roll(game: object, seat: number): number {
    let seats = this.games.get(game);
    if (!seats) this.games.set(game, (seats = new Map()));
    let w = seats.get(seat);
    if (!w) seats.set(seat, (w = { since: 0, limit: this.rand(4, 6) }));
    const n = w.since + 1 >= w.limit ? 6 : this.rand(1, 7);
    if (n === 6) seats.set(seat, { since: 0, limit: this.rand(4, 6) });
    else w.since++;
    return n;
  }
}
