/** One nightly dump of the game, as counts (see .github/scripts/global-stats.py). */
export interface GlobalDay {
  /** Farms ever created. */
  total: number;
  /** Farms that played in the last 1 / 7 / 30 / 90 days. */
  a1: number; a7: number; a30: number; a90: number;
  /** Blacklisted farms among the 90-day actives. */
  bl: number;
  /** Share of the farms created 8 to 14 days earlier that still played in the last 7 days. */
  ret: number | null;
}
export interface GlobalData { days: Record<string, GlobalDay>; created: Record<string, number> }

export type Trend = "up" | "flat" | "down";
export interface GlobalHealth {
  day: string;
  last: GlobalDay;
  /** New farms per day: last 7 days, the 30 days before, and the change between them. */
  new7: number; new30: number; newChange: number;
  /** Daily actives against the oldest reading at most 30 days back (null with one reading). */
  activeChange: number | null; activeFrom?: string;
  /** Daily actives as a share of the monthly ones: how often players come back. */
  stickiness: number;
  trend: Trend;
  verdict: string;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const FLAT = 0.05;

/** Where the game stands: is it gaining players, holding, or losing them. */
export function globalHealth(data: GlobalData | undefined): GlobalHealth | null {
  const days = Object.keys(data?.days ?? {}).sort();
  if (!data || !days.length) return null;
  const day = days[days.length - 1], last = data.days[day];
  const created = Object.entries(data.created).sort(([a], [b]) => a.localeCompare(b)).map(([, n]) => n);
  const new7 = avg(created.slice(-7)), new30 = avg(created.slice(-37, -7));
  const newChange = new30 > 0 ? new7 / new30 - 1 : 0;
  const cut = new Date(`${day}T12:00:00Z`); cut.setUTCDate(cut.getUTCDate() - 30);
  const from = days.find((d) => d >= cut.toISOString().slice(0, 10) && d < day);
  const activeChange = from ? last.a1 / data.days[from].a1 - 1 : null;
  // New players weigh most: actives follow them a few weeks later.
  const score = activeChange === null ? newChange : (newChange + activeChange * 2) / 3;
  const trend: Trend = score > FLAT ? "up" : score < -FLAT ? "down" : "flat";
  const verdict = trend === "up" ? "Le jeu progresse" : trend === "down" ? "Le jeu recule" : "Le jeu stagne";
  return { day, last, new7, new30, newChange, activeChange, activeFrom: from, stickiness: last.a30 ? last.a1 / last.a30 : 0, trend, verdict };
}

/** New farms per day with a 7-day moving average, oldest first. */
export function createdSeries(data: GlobalData | undefined): { day: string; n: number; avg7: number }[] {
  const rows = Object.entries(data?.created ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return rows.map(([day, n], i) => ({ day, n, avg7: avg(rows.slice(Math.max(0, i - 6), i + 1).map(([, v]) => v)) }));
}
