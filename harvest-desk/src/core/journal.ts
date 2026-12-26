/**
 * What the app remembers from one reading of the farm to the next. Pure functions shared by the
 * desktop app (electron/main.ts) and the iPhone/iPad app (src/mobile/phone.ts); each keeps the
 * result in its own files.
 */
import type { Snapshot } from "../shared/types";
import { ownedSpeed } from "./catchup";
import type { Market } from "./engine";
import type { Farm, Order } from "./farm";
import { type FarmMeta, ledgerFromMetas, type LedgerEntry, metaOf, restBetween, thinMetas } from "./ledger";
import { floorOfKey, mergeTrades, type NftTrade, tradesBetween } from "./nftActivity";
import { mergeRemoteReads, type ProcLog, updateProcs } from "./procs";
import { trackedPrices } from "./resourcePrices";
import { parseYakaData, type YakaData } from "./yakamon";

export const KEEP_DAYS = 35;
const HOUR = 3_600_000;
const MAX_ORDERS = 3000;

export type HandEntry = { id: string; at: number; usd: number; label: string };

export interface Journal {
  snapshots: Snapshot[];
  metas: FarmMeta[];
  manual: HandEntry[];
  orders: Order[];
  procs: ProcLog | null;
  nfts: NftTrade[];
}

export const emptyJournal = (): Journal => ({ snapshots: [], metas: [], manual: [], orders: [], procs: null, nfts: [] });

/** Keeps only the counters the engine reads, to keep history files small. */
export function trimActivity(fa: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(fa)) {
    if (/(Mined|Crafted|Fed|Collected|Harvested|Planted|Seed Bought|Chopped|Fertilised|Gems Spent)$/.test(k)) out[k] = v;
  }
  return out;
}

/** One counters snapshot per hour over the last 35 days; `add` wins over what is stored for its hour. */
export function mergeSnapshots(stored: Snapshot[], add: Snapshot[], now: number): Snapshot[] {
  const cutoff = now - KEEP_DAYS * 24 * HOUR;
  const byHour = new Map<number, Snapshot>();
  for (const s of [...stored, ...add]) if (s.at > cutoff) byHour.set(Math.floor(s.at / HOUR), s);
  return [...byHour.values()].sort((a, b) => a.at - b.at);
}

const mergeOrders = (stored: Order[], add: Order[]) => {
  const byId = new Map(stored.map((o) => [o.id, o]));
  for (const o of add) if (Object.keys(o.items ?? {}).length) byId.set(o.id, o);
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_ORDERS);
};

/** Stores what one farm reading tells: counters, ledger reading, NFT trades, delivery orders, pops. */
export function applyReading(j: Journal, at: number, farm: Farm & { farmActivity?: Record<string, number> }, market: Market, now: number): Journal {
  const snap: Snapshot = { at, mt: Number(farm.bumpkin?.skills?.["Money Tree"] ?? 0), own: ownedSpeed(farm), farmActivity: trimActivity(farm.farmActivity ?? {}) };
  const meta = metaOf(farm, at, market);
  // Resource prices only for a live reading: imported dumps are read with today's market.
  if (now - at < HOUR) meta.prices = trackedPrices(market);
  // NFT trades are read between the latest reading and this one, before thinning merges them.
  let nfts = j.nfts;
  const prev = j.metas.reduce<FarmMeta | undefined>((p, m) => (m.at < at && (!p || m.at > p.at) ? m : p), undefined);
  if (prev && j.metas.every((m) => m.at <= at)) {
    const found = tradesBetween(prev, meta, restBetween(prev, meta), floorOfKey(market));
    if (found.length) nfts = mergeTrades(nfts, found);
  }
  return {
    ...j,
    snapshots: mergeSnapshots(j.snapshots, [snap], now),
    metas: thinMetas([...j.metas.filter((m) => m.at !== at), meta], now),
    orders: mergeOrders(j.orders, farm.delivery?.orders ?? []),
    // Pops are read from live readings only: an old nightly dump would open a gap in the log.
    procs: now - at < 30 * 60_000 ? updateProcs(j.procs, farm as any, at) : j.procs,
    nfts,
  };
}

/** Ledger = moves found between readings + moves typed by hand, newest first. */
export function journalLedger(j: Pick<Journal, "metas" | "manual">): LedgerEntry[] {
  const hand = j.manual.map((m) => ({ id: m.id, at: m.at, kind: "manual" as const, usd: m.usd, label: m.label }));
  return [...ledgerFromMetas(j.metas), ...hand].sort((a, b) => b.at - a.at);
}

/** $ per FLOWER of the reading closest to `at` (within a day), else `fallback`. */
export function nearestRate(metas: FarmMeta[], at: number, fallback?: number): number | undefined {
  const m = metas.reduce<FarmMeta | undefined>((p, x) => (!p || Math.abs(x.at - at) < Math.abs(p.at - at) ? x : p), undefined);
  return m && Math.abs(m.at - at) < 24 * HOUR ? m.usd : fallback;
}

// ---------- History handed from the PC to the iPhone or iPad ----------

export const BACKUP_KIND = "harvest-desk-history";
/** Never holds the API key. */
export interface Backup extends Journal { kind: typeof BACKUP_KIND; v: 1; at: number; yakamon: YakaData }

export const makeBackup = (j: Journal, yakamon: YakaData, at: number): Backup => ({ kind: BACKUP_KIND, v: 1, at, yakamon, ...j });

export function parseBackup(text: string): Backup {
  let b: any;
  try { b = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Error("Ce fichier n'est pas un historique Harvest Desk."); }
  if (b?.kind !== BACKUP_KIND) throw new Error("Ce fichier n'est pas un historique Harvest Desk.");
  const list = (v: unknown) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === "object") as any[];
  const dated = (v: unknown) => list(v).filter((x) => Number.isFinite(x.at));
  const p = b.procs;
  return {
    kind: BACKUP_KIND, v: 1, at: Number(b.at) || 0, yakamon: parseYakaData(b.yakamon),
    snapshots: dated(b.snapshots).filter((s) => s.farmActivity), metas: dated(b.metas), manual: dated(b.manual),
    orders: list(b.orders).filter((o) => o.id), nfts: dated(b.nfts),
    procs: p && Array.isArray(p.events) && Number.isFinite(p.since) ? { since: p.since, events: p.events, reads: Array.isArray(p.reads) ? p.reads : [] } : null,
  };
}

/** Adds the PC's history to what the phone already has. Importing the same file twice changes nothing. */
export function mergeBackup(j: Journal, b: Backup, now: number): Journal {
  const metas = new Map([...j.metas, ...b.metas].map((m) => [m.at, m]));
  const manual = new Map([...j.manual, ...b.manual].map((m) => [m.id, m]));
  // The PC's trades first: it saw them live. Both devices can have found the same one.
  const known = new Set(b.nfts.map((t) => t.id));
  const mine = j.nfts.filter((t) => !known.has(t.id));
  const nfts = [...mergeTrades(b.nfts, mine.filter((t) => t.how !== "manual")), ...mine.filter((t) => t.how === "manual")];
  return {
    snapshots: mergeSnapshots(b.snapshots, j.snapshots, now),
    metas: thinMetas([...metas.values()].sort((x, y) => x.at - y.at), now),
    manual: [...manual.values()],
    orders: mergeOrders(b.orders, j.orders),
    procs: mergeProcs(b.procs, j.procs),
    nfts: nfts.sort((x, y) => y.at - x.at),
  };
}

function mergeProcs(a: ProcLog | null, b: ProcLog | null): ProcLog | null {
  if (!a || !b) return a ?? b;
  const events = [...a.events];
  for (const e of b.events) if (!events.some((x) => x.boost === e.boost && x.at === e.at)) events.push(e);
  // The readings go through the usual merge, which also flags the pops older than the log.
  const base: ProcLog = { since: Math.min(a.since, b.since), events, reads: a.reads };
  return mergeRemoteReads(base, b.reads.map(([at, x, y, z]) => ({ at, c: [x, y, z] }))) ?? base;
}
