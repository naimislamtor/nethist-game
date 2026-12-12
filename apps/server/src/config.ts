// All settings come from environment variables so the same code runs on
// Render, a VPS or a laptop without changes.
const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  port: num(process.env.PORT, 8080),
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  supabaseUrl: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
  // Secret key (sb_secret_...): server only, used to change coin balances. Never put it in the app.
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY,
  maxMessageBytes: 4 * 1024,
  // a voice message or profile picture (base64), checked again per type
  maxUploadBytes: 900 * 1024,
  maxMessagesPerSecond: 20,
};
