/**
 * Money Tree is not random: the game draws each chop from a fixed sequence
 * (events/landExpansion/chop.ts → getReward, lib/prng.ts). A chop pops when
 *   prng(farmId, KNOWN_IDS[tree], "<Kind> Tree Chopped" before the chop, "Money Tree") × 100 < rank
 * and pays 200 coins × the tree multiplier. Knowing the counters, every past and future pop is known.
 */

export const MT_KINDS = [
  { kind: "Basic Tree", tree: "Tree", itemId: 618 },
  { kind: "Ancient Tree", tree: "Ancient Tree", itemId: 2702 },
  { kind: "Sacred Tree", tree: "Sacred Tree", itemId: 2703 },
] as const;
export type MtKind = (typeof MT_KINDS)[number]["kind"];
export const MT_COINS = 200;
/** Days of past chops the revenue counts. */
export const MT_WINDOW = 30;

const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const NAME = hash("Money Tree");

/** lib/prng.ts, MurmurHash3 style, between 0 and 1. */
export function prng(farmId: number, itemId: number, counter: number): number {
  const seed = (Math.imul(farmId, 0x85ebca6b) + Math.imul(itemId, 0x9e3779b9) + Math.imul(counter, 0x27d4eb2f) + Math.imul(NAME, 0x517cc1b7)) >>> 0;
  let t = seed ^ (seed >>> 16);
  t = Math.imul(t, 0x21f0aaad);
  t = t ^ (t >>> 15);
  t = Math.imul(t, 0x735a2d97);
  return ((t ^ (t >>> 15)) >>> 0) / 2 ** 32;
}

/** Does the chop made when the counter reads `counter` pop at this rank (1 to 3)? */
export const pops = (farmId: number, itemId: number, counter: number, rank: number) => rank > 0 && prng(farmId, itemId, counter) * 100 < rank;

/** Pops among the chops numbered from `from` (included) to `to` (excluded). */
export function popsBetween(farmId: number, itemId: number, from: number, to: number, rank: number): number[] {
  const out: number[] = [];
  for (let c = Math.max(0, Math.floor(from)); c < Math.floor(to); c++) if (pops(farmId, itemId, c, rank)) out.push(c);
  return out;
}

/** Rank the farm had when a past chop was made: by tree kind and chop counter. */
export type PastRank = (kind: string, counter: number) => number;

/**
 * Money Tree ranks of Wzx's farm before snapshots recorded them (19/12/2026): rank 1, then 2
 * (read at 17:43 UTC), then 3 (read at 19:22 UTC).
 */
export const MT_RANK_HISTORY: { until: number; rank: number }[] = [
  { until: Date.parse("2026-12-19T17:43:00Z"), rank: 1 },
  { until: Date.parse("2026-12-19T19:22:00Z"), rank: 2 },
];

/** Rank at a snapshot: the one it recorded, else the known history, else today's. */
export function snapRank(snap: { at: number; mt?: number }, current: number): number {
  if (snap.mt !== undefined) return snap.mt;
  return MT_RANK_HISTORY.find((h) => snap.at < h.until)?.rank ?? current;
}

/**
 * Past rank by chop counter, from the snapshots: a chop belongs to the last reading at or before
 * its counter. Chops after the last reading are at today's rank.
 */
export function pastRanks(snaps: { at: number; mt?: number; farmActivity: Record<string, number> }[], current: number): PastRank {
  const byKind = new Map<string, { c: number; rank: number }[]>();
  for (const { kind } of MT_KINDS) {
    const k = `${kind} Chopped`;
    byKind.set(kind, snaps.filter((s) => s.farmActivity[k] !== undefined).map((s) => ({ c: s.farmActivity[k], rank: snapRank(s, current) })).sort((a, b) => a.c - b.c));
  }
  return (kind, counter) => {
    const l = byKind.get(kind) ?? [];
    if (!l.length || counter >= l[l.length - 1].c) return current;
    let r = l[0].rank;
    for (const x of l) { if (x.c > counter) break; r = x.rank; }
    return r;
  };
}

const popsPast = (farmId: number, kind: string, itemId: number, from: number, to: number, rank: PastRank) => {
  let n = 0;
  for (let c = Math.max(0, Math.floor(from)); c < Math.floor(to); c++) if (pops(farmId, itemId, c, rank(kind, c))) n++;
  return n;
};

export interface KindForecast {
  kind: MtKind;
  mult: number;
  /** Chops per day measured. */
  perDay: number;
  counter: number;
  /** Chops left before the next pop, and roughly when, in days. */
  nextIn: number | null;
  nextDays: number | null;
  past: { pops: number; coins: number; expected: number };
  week: { pops: number; coins: number };
  month: { pops: number; coins: number; expected: number };
}

/**
 * Past 30 days and next 7 and 30 days of each tree kind, from the counters and the chop pace.
 * `mults`: multiplier of each tree kind on the farm.
 */
export function forecast(farmId: number, activity: Record<string, number>, rates: Record<string, number>, mults: Record<string, number>, rank: number, past: PastRank = () => rank): KindForecast[] {
  return MT_KINDS.map(({ kind, itemId }) => {
    const counter = Number(activity[`${kind} Chopped`] ?? 0), perDay = rates[`${kind} Chopped`] ?? 0, mult = mults[kind] ?? 1;
    const each = MT_COINS * mult, chance = rank / 100;
    const span = (days: number) => Math.round(perDay * days);
    const back = popsPast(farmId, kind, itemId, counter - span(MT_WINDOW), counter, past);
    const week = popsBetween(farmId, itemId, counter, counter + span(7), rank).length;
    const month = popsBetween(farmId, itemId, counter, counter + span(30), rank).length;
    let nextIn: number | null = null;
    if (rank > 0) for (let c = counter; c < counter + 5000; c++) if (pops(farmId, itemId, c, rank)) { nextIn = c - counter + 1; break; }
    return {
      kind, mult, perDay, counter, nextIn, nextDays: nextIn !== null && perDay > 0 ? nextIn / perDay : null,
      past: { pops: back, coins: back * each, expected: expectedPast(kind, counter - span(MT_WINDOW), counter, past) * each },
      week: { pops: week, coins: week * each },
      month: { pops: month, coins: month * each, expected: span(30) * chance * each },
    };
  });
}

/** Expected pops over past chops, each at the rank it was made with. */
function expectedPast(kind: string, from: number, to: number, rank: PastRank) {
  let e = 0;
  for (let c = Math.max(0, Math.floor(from)); c < Math.floor(to); c++) e += rank(kind, c) / 100;
  return e;
}

/** Coins per day Money Tree really paid on one tree kind over the last 30 days of chops. */
export function realCoinsPerDay(farmId: number, kind: string, counter: number, perDay: number, mult: number, rank: number): number {
  const k = MT_KINDS.find((x) => x.kind === kind);
  if (!k || perDay <= 0) return 0;
  const n = popsBetween(farmId, k.itemId, counter - Math.round(perDay * MT_WINDOW), counter, rank).length;
  return (n * MT_COINS * mult) / MT_WINDOW;
}

export interface MtDay { day: number; pops: number; coins: number; expectedCoins: number; chops: number }

/**
 * Pops per day replayed from the counter readings: each pair of readings owns the chops between
 * them, counted on the day of the later one. `mults`: multiplier of each tree kind.
 */
export function dailyPops(farmId: number, snaps: { at: number; mt?: number; farmActivity: Record<string, number> }[], mults: Record<string, number>, rank: number): MtDay[] {
  const days = new Map<number, MtDay>();
  const dayOf = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  for (let i = 1; i < snaps.length; i++) {
    const a = snaps[i - 1].farmActivity, b = snaps[i].farmActivity, d = dayOf(snaps[i].at);
    // The chops between two readings were made at the rank of the earlier one.
    const r = snapRank(snaps[i - 1], rank);
    const row = days.get(d) ?? { day: d, pops: 0, coins: 0, expectedCoins: 0, chops: 0 };
    for (const { kind, itemId } of MT_KINDS) {
      const k = `${kind} Chopped`;
      if (a[k] === undefined || b[k] === undefined || b[k] <= a[k]) continue;
      const each = MT_COINS * (mults[kind] ?? 1);
      const n = popsBetween(farmId, itemId, a[k], b[k], r).length;
      row.pops += n; row.coins += n * each; row.chops += b[k] - a[k];
      row.expectedCoins += (b[k] - a[k]) * (r / 100) * each;
    }
    days.set(d, row);
  }
  return [...days.values()].sort((x, y) => x.day - y.day);
}
