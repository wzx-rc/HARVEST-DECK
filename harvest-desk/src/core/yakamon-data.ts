/**
 * Numbers read from the Yakamon screenshots (yakamon/data.json), turned into a daily follow-up:
 * the FLOWER balance day after day with the gain of each day, and the price of each resource.
 * The file is written by hand or by Claude from the pictures; nothing comes from the game.
 */

import type { YakaData, YakaEntry } from "./yakamon";
export type { YakaData } from "./yakamon";

export interface GainDay {
  day: string;
  /** Last balance read that day, if any. */
  balance: number | null;
  /** What the day brought: the gains read that day, else the balance change since the previous day. */
  gain: number | null;
  /** Sum of the daily gains up to this day. */
  total: number;
}

export interface PriceSeries { item: string; points: { day: string; value: number }[] }

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const norm = (s?: string) => (s ?? "").trim().toLowerCase();

/** Every entry of both tabs, oldest first (by day, then time). */
function entries(data: YakaData | null | undefined): YakaEntry[] {
  const all = [...(data?.trading ?? []), ...(data?.gain ?? [])].filter((e) => e && isDay(e.day) && Array.isArray(e.values));
  return all.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? "").localeCompare(b.time ?? ""));
}

/** Days, oldest first, with the balance of the day, its gain and the running total. */
export function dailyGains(data: YakaData | null | undefined): GainDay[] {
  const balance = new Map<string, number>();
  const gains = new Map<string, number>();
  for (const e of entries(data)) {
    for (const v of e.values) {
      const n = num(v?.value);
      if (n === null) continue;
      if (norm(v.label) === "solde") balance.set(e.day, n);
      else if (norm(v.label) === "gain") gains.set(e.day, (gains.get(e.day) ?? 0) + n);
    }
  }
  const days = [...new Set([...balance.keys(), ...gains.keys()])].sort();
  let total = 0, prev: number | null = null;
  return days.map((day) => {
    const b = balance.get(day) ?? null;
    const g = gains.has(day) ? gains.get(day)! : b !== null && prev !== null ? b - prev : null;
    if (b !== null) prev = b;
    total += g ?? 0;
    return { day, balance: b, gain: g, total };
  });
}

/** One line per resource: its last price read each day. */
export function priceSeries(data: YakaData | null | undefined): PriceSeries[] {
  const m = new Map<string, Map<string, number>>();
  for (const e of entries(data)) {
    for (const v of e.values) {
      const n = num(v?.value);
      if (n === null || norm(v.label) !== "prix" || !v.item) continue;
      if (!m.has(v.item)) m.set(v.item, new Map());
      m.get(v.item)!.set(e.day, n);
    }
  }
  return [...m.entries()].map(([item, d]) => ({ item, points: [...d.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, value]) => ({ day, value })) }));
}

/** "YYYY-MM-DD" moved by n calendar days. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * The balance over the last `range` days ending on `today`: every calendar day of the window (for the axis),
 * the days with a balance read, and the change from the first to the last of them (null under two).
 */
export function balanceWindow(gains: GainDay[], range: number, today: string) {
  const start = addDays(today, -(range - 1));
  const days = Array.from({ length: range }, (_, i) => addDays(start, i));
  const points = gains.filter((g): g is GainDay & { balance: number } => g.balance !== null && g.day >= start && g.day <= today);
  const change = points.length > 1 ? points[points.length - 1].balance - points[0].balance : null;
  return { days, points, change };
}
