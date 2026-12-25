import type { Farm } from "./farm";
import type { Market } from "./engine";
import { itemDiff, metaTrades, type MetaTrade } from "./nftActivity";

/** What the ledger keeps of each farm reading. Small on purpose: one is stored per hour. */
export interface FarmMeta {
  at: number;
  /** USD per FLOWER when the reading was taken. */
  usd: number;
  balance: number;
  withdrawn: number;
  soldCount: number;
  /** Owned NFTs and wearables worth at least a few FLOWER, to name purchases and sales. */
  items: Record<string, number>;
  /** Pending orders paid in FLOWER. */
  flowerOrders: Record<string, { npc: string; sfl: number }>;
  delivered: Record<string, number>;
  /** Open marketplace listings and offers for NFTs, to price NFT trades exactly. */
  trades?: Record<string, MetaTrade>;
  /** FLOWER price of the tracked resources at that reading (since 22/12/2026, live readings only). */
  prices?: Record<string, number>;
  /** Buds are listed in `items` (readings before this field did not). */
  buds?: true;
}

export type EntryKind = "withdraw" | "delivery" | "purchase" | "sale" | "spend" | "income" | "manual";

export interface LedgerEntry {
  id: string;
  at: number;
  kind: EntryKind;
  /** Signed: positive comes in, negative goes out. */
  flower?: number;
  usd: number;
  label: string;
  detail?: string;
  /** Purchase or sale of an NFT or wearable (one of the tracked items came or went). */
  nft?: boolean;
}

const NFT_MIN = 20, WEARABLE_MIN = 5;

export function metaOf(farm: Farm, at: number, market: Market): FarmMeta {
  const items: Record<string, number> = {};
  for (const [k, v] of Object.entries(farm.inventory ?? {})) {
    if ((market.nftFloors[k] ?? 0) >= NFT_MIN && Number(v) > 0) items[k] = Number(v);
  }
  for (const [k, v] of Object.entries(farm.wardrobe ?? {})) {
    if ((market.nftFloors[k] ?? 0) >= WEARABLE_MIN && v > 0) items[`👕 ${k}`] = v;
  }
  for (const id of Object.keys(farm.buds ?? {})) items[`Bud #${id}`] = 1;
  const flowerOrders: FarmMeta["flowerOrders"] = {};
  for (const o of farm.delivery?.orders ?? []) if (o.reward?.sfl) flowerOrders[o.id] = { npc: o.from, sfl: o.reward.sfl };
  const delivered: Record<string, number> = {};
  for (const [k, v] of Object.entries(farm.npcs ?? {})) delivered[k] = v.deliveryCount ?? 0;
  return {
    at, usd: market.flowerUsd, balance: Number(farm.balance ?? 0), withdrawn: farm.bank?.withdrawnAmount ?? 0,
    soldCount: farm.trades?.soldCount ?? 0, items, flowerOrders, delivered,
    trades: metaTrades(farm.trades), buds: true,
  };
}

const names = (m: Record<string, number>) => Object.entries(m).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k).replace("👕 ", "")).join(", ");

/** FLOWER moves between two readings, split by cause. Whatever is left is a purchase, a sale or in-game spending. */
/** FLOWER paid for deliveries between two readings, and who paid it. */
function deliveredBetween(a: FarmMeta, b: FarmMeta) {
  let delivered = 0;
  const who: string[] = [];
  for (const [id, o] of Object.entries(a.flowerOrders)) {
    if (!b.flowerOrders[id] && (b.delivered[o.npc] ?? 0) > (a.delivered[o.npc] ?? 0)) { delivered += o.sfl; who.push(o.npc); }
  }
  return { delivered, who };
}

/** FLOWER that moved between two readings other than withdrawals and deliveries: purchases, sales, spending. */
export function restBetween(a: FarmMeta, b: FarmMeta): number {
  return b.balance - a.balance + (b.withdrawn - a.withdrawn) - deliveredBetween(a, b).delivered;
}

export function diffMeta(a: FarmMeta, b: FarmMeta): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  const usd = b.usd;
  const push = (kind: EntryKind, flower: number, label: string, detail?: string, nft?: boolean) => {
    if (Math.abs(flower) < 0.01) return;
    out.push({ id: `${b.at}-${kind}`, at: b.at, kind, flower, usd: flower * usd, label, detail, ...(nft ? { nft } : {}) });
  };
  const withdrawn = b.withdrawn - a.withdrawn;
  push("withdraw", -withdrawn, "Retrait vers le portefeuille");

  const { delivered, who } = deliveredBetween(a, b);
  push("delivery", delivered, "Livraisons payées en FLOWER", who.join(", "));

  const { gained, lost } = itemDiff(a, b);
  // One of our NFT listings closed: the money that came in is that sale, even when the item was not tracked.
  const nftListing = Object.entries(a.trades ?? {}).find(([id, t]) => t.kind === "listing" && !b.trades?.[id]);
  if (nftListing) for (const [k, n] of Object.entries(nftListing[1].items)) lost[k] = Math.max(lost[k] ?? 0, n);
  const rest = restBetween(a, b);
  if (rest < 0) push(Object.keys(gained).length ? "purchase" : "spend", rest, Object.keys(gained).length ? "Achats" : "Dépenses en jeu", names(gained) || undefined, Object.keys(gained).length > 0);
  else push(b.soldCount > a.soldCount || Object.keys(lost).length ? "sale" : "income", rest, b.soldCount > a.soldCount || Object.keys(lost).length ? "Ventes" : "Autres gains", names(lost) || undefined, Object.keys(lost).length > 0);
  return out;
}

export function ledgerFromMetas(metas: FarmMeta[]): LedgerEntry[] {
  const s = [...metas].sort((x, y) => x.at - y.at);
  const out: LedgerEntry[] = [];
  for (let i = 1; i < s.length; i++) out.push(...diffMeta(s[i - 1], s[i]));
  return out;
}

/** Keeps one reading per hour for 35 days, then one per day. Ledger totals do not change. */
export function thinMetas(metas: FarmMeta[], now: number): FarmMeta[] {
  const s = [...metas].sort((x, y) => x.at - y.at);
  const keep: FarmMeta[] = [];
  for (const m of s) {
    const slot = now - m.at > 35 * 86_400_000 ? 86_400_000 : 3_600_000;
    const last = keep[keep.length - 1];
    if (last && Math.floor(last.at / slot) === Math.floor(m.at / slot)) keep[keep.length - 1] = m;
    else keep.push(m);
  }
  return keep;
}

export interface Gains {
  /** FLOWER earned in the game: deliveries, sales, other gains (NFT sales only when asked). */
  made: number;
  /** FLOWER spent in the game (NFT purchases only when asked). */
  spent: number;
  /** made − spent. */
  gain: number;
  /** FLOWER taken out of the game to the wallet. */
  out: number;
  /** NFT sales and purchases, counted or not. */
  nftSold: number;
  nftBought: number;
}

/** FLOWER of an entry; one typed in dollars is converted at `rate` ($ per FLOWER). */
export const flowerOf = (e: LedgerEntry, rate: number) => e.flower ?? (rate > 0 ? e.usd / rate : 0);

/** "Gains" view: what the farm made and spent, with or without NFT trades. Withdrawals stay apart. */
export function gains(entries: LedgerEntry[], withNft: boolean, rate: number): Gains {
  const g: Gains = { made: 0, spent: 0, gain: 0, out: 0, nftSold: 0, nftBought: 0 };
  for (const e of entries) {
    const f = flowerOf(e, rate);
    if (e.kind === "withdraw") { g.out += -f; continue; }
    if (e.nft) { if (f > 0) g.nftSold += f; else g.nftBought += -f; if (!withNft) continue; }
    if (f > 0) g.made += f; else g.spent += -f;
  }
  g.gain = g.made - g.spent;
  return g;
}

export interface SalesTrend {
  /** FLOWER from resource sales (NFT trades left out) for each of the last days, oldest first. */
  days: { t: number; fl: number; avg7: number }[];
  avg7: number;
  avg30: number;
  avgAll: number;
  /** First reading of the ledger. */
  since: number;
}

/**
 * FLOWER cashed from selling resources: the ledger's "sale" entries that are not NFT trades
 * (balance rise between two readings while the sold-listings count went up). Spending in the
 * same hour is netted against it, so a day can read low; the 7-day average smooths that.
 */
export function resourceSales(entries: LedgerEntry[], now: number, shown = 30): SalesTrend {
  const DAY = 86_400_000;
  const sales = entries.filter((e) => e.kind === "sale" && !e.nft && (e.flower ?? 0) > 0);
  const since = entries.length ? Math.min(...entries.map((e) => e.at)) : now;
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const t0 = start.getTime() - (shown + 6) * DAY;
  const bins = [...Array(shown + 7)].map((_, i) => ({ t: t0 + i * DAY, fl: 0 }));
  for (const e of sales) {
    const i = Math.floor((e.at - t0) / DAY);
    if (i >= 0 && i < bins.length) bins[i].fl += e.flower!;
  }
  const tracked = (t: number) => t + DAY > since;
  const days = bins.slice(7).map((b, k) => {
    const win = bins.slice(k + 1, k + 8).filter((x) => tracked(x.t));
    return { t: b.t, fl: b.fl, avg7: win.length ? win.reduce((a, x) => a + x.fl, 0) / win.length : 0 };
  }).filter((d) => tracked(d.t));
  const sum = (ms: number) => sales.filter((e) => now - e.at <= ms).reduce((a, e) => a + e.flower!, 0);
  const span = (ms: number) => Math.max(1, Math.min(ms, now - since) / DAY);
  return {
    days, since,
    avg7: sum(7 * DAY) / span(7 * DAY),
    avg30: sum(30 * DAY) / span(30 * DAY),
    avgAll: sales.reduce((a, e) => a + e.flower!, 0) / span(Infinity),
  };
}
