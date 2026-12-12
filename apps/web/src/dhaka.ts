// Daily things (gift, daily tasks) reset at midnight Dhaka time (UTC+6, no daylight saving).
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** e.g. "2026-12-13": the current day in Dhaka. */
export function dhakaDay(now = Date.now()): string {
  return new Date(now + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}
/** Milliseconds until the next Dhaka midnight. */
export function msUntilDhakaMidnight(now = Date.now()): number {
  const t = now + DHAKA_OFFSET_MS;
  return 86_400_000 - (t % 86_400_000);
}
