# Local tests

Automated checks that run against a tiny stand-in for Supabase (no real data touched).

```bash
node tests/mock-supabase.mjs &
(cd apps/server && ALLOWED_ORIGINS=http://localhost:5174,http://localhost:5175 CHESS_TEST_BASE_MS=2000 PORT=8090 SUPABASE_URL=http://localhost:8099 SUPABASE_PUBLISHABLE_KEY=pk SUPABASE_SECRET_KEY=sb_secret_test npx tsx src/index.ts) &
node tests/chess.test.mjs
```

Sholo Guti: start the server with `SHOLO_TEST_BASE_MS=2000` instead, then `node tests/sholo.test.mjs`.
Board rules (no server needed): `npx tsx tests/sholo-engine.test.ts`.

Rongberong: start the server with `RONG_TEST_TURN_MS=1500`, then `node tests/rong.test.mjs` (bots play a whole 3-player game).
Who is Spy: start the server with `SPY_TEST_MS=1500`, then `npx tsx tests/spy.test.mjs` (5 players: clues, votes, tie, timeouts, a leaver, both sides winning).
Quick match: `npx tsx tests/quickmatch.test.mjs` (a second "open to all" player joins the waiting room; Ludo starts when full).
Ludo pair choice: `npx tsx tests/ludo-pair-choice.test.ts` (tapping either of two stacked pieces offers one-piece and pair moves).
Ludo push-back rules: `npx tsx tests/ludo-kajano.test.ts` (a pushed-back piece goes round once more, no push-back after a piece is home, team hand-over).
Profiles: `node tests/profile.test.mjs` with the mock + test server (two-player colour choice, Ludo emoji, wins saved after a game, profile card, name change).
Rongberong now also checks the Wild +4 take / challenge and that chat floats (not saved). Profiles test also sends a chat picture.
Voice: `PW=<path to playwright-core> CHROME=/usr/bin/google-chrome node tests/voice-mesh.test.mjs` (needs the test server on 8090 and vite on 5174) checks three players all hear each other, also after one reconnects.
