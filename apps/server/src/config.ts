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
  maxMessageBytes: 4 * 1024,
  maxMessagesPerSecond: 20,
};
