# Game App

Android + Web সোশ্যাল মাল্টিপ্লেয়ার গেম।

## কাঠামো

| ফোল্ডার | কী আছে | কোথায় চলবে |
|---|---|---|
| `apps/web` | Website (React + Vite)। পরে এটাকেই Capacitor দিয়ে Android app বানানো হবে | Vercel |
| `apps/server` | API + WebSocket game server (Node.js), Docker-এ চলে | Render (Singapore) |
| `packages/shared` | Client আর server দুই দিকের message-এর নিয়ম | — |

নিয়ম: coin, score, match result সবসময় server যাচাই করবে। গোপন key (যেমন Supabase secret key) শুধু server-এর environment variable-এ থাকবে, কখনো `apps/web`-এ নয়।

## লোকালে চালানো

একবারই লাগবে:

```bash
cd ~/game-app
npm install
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env
```

প্রতিবার চালাতে:

```bash
npm run dev
```

তারপর browser-এ http://localhost:5173 খুলুন। বন্ধ করতে terminal-এ `Ctrl + C`।

অন্য কমান্ড: `npm run build` (সব build), `npm run typecheck` (কোডে ভুল খোঁজা)।
