/** FLOWER price history, from the price saved with every reading of the farm. */
export interface RatePoint { at: number; usd: number }

const DAY = 86_400_000;

/** Readings of the last `days` days (all of them with Infinity), oldest first, one per hour at most. */
export function rateWindow(points: RatePoint[], days: number, now: number) {
  const from = Number.isFinite(days) ? now - days * DAY : -Infinity;
  const sorted = points.filter((p) => p.usd > 0 && p.at >= from && p.at <= now + DAY).sort((a, b) => a.at - b.at);
  const out: RatePoint[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last && Math.floor(last.at / 3_600_000) === Math.floor(p.at / 3_600_000)) out[out.length - 1] = p;
    else out.push(p);
  }
  if (!out.length) return { points: out, first: undefined, last: undefined, change: null, min: undefined, max: undefined };
  const first = out[0], last = out[out.length - 1];
  const min = out.reduce((a, p) => (p.usd < a.usd ? p : a)), max = out.reduce((a, p) => (p.usd > a.usd ? p : a));
  return { points: out, first, last, change: out.length > 1 ? (last.usd / first.usd - 1) * 100 : null, min, max };
}
