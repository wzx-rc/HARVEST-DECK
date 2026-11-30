import ids from "./data/ids.json";
import type { FarmMeta } from "./ledger";
import type { Market } from "./engine";
import { MARKET_TAX } from "./marketplace";

/**
 * NFT trades (collectibles, wearables, Buds) found between two farm readings.
 * The farm only keeps open marketplace listings and offers, so each reading stores the ones for NFTs:
 * when an item comes in while one of our offers for it closes, the price is that offer's price;
 * when one goes out while one of our listings for it closes, it is the listing's price.
 * Otherwise the price is the FLOWER that moved in the same hour, or left blank to type in.
 */
export interface NftTrade {
  id: string;
  at: number;
  side: "buy" | "sell";
  /** Game name ("Lava Swimwear", "Bud #2500"). */
  item: string;
  collection: "collectibles" | "wearables" | "buds";
  qty: number;
  /** Price in FLOWER: what was paid, or the sale price before the 10 % tax. */
  flower?: number;
  /** FLOWER received on a sale, after the tax. */
  net?: number;
  /** $ per FLOWER on that day. */
  rate?: number;
  /** offer/listing: exact price of our own offer or listing. estimate: FLOWER moved in the same hour. manual: typed in. */
  how: "offer" | "listing" | "estimate" | "unknown" | "manual";
  /** The price was corrected by hand. */
  edited?: boolean;
  /** Typed without its $ value: the rate is the nearest reading's, or today's. */
  rateGuess?: boolean;
  /** Removed by hand from the list (kept so the next reading does not add it again). */
  hidden?: boolean;
  /** The readings were far apart: the trade happened between this time and `at`. */
  after?: number;
}

/** An open offer or listing of ours, for an NFT. Items use the ledger's keys ("👕 " before wearables). */
export interface MetaTrade { kind: "offer" | "listing"; items: Record<string, number>; sfl: number; tax?: number; done?: number }

const PLACEABLE = new Set<string>(ids.placeable);
const COLLECTIBLES = ids.collectibles as Record<string, number>;
const WEARABLES = ids.wearables as Record<string, number>;
const W = "👕 ";
const ESTIMATE_GAP = 3 * 3_600_000;

type RawTrade = { collection?: string; items?: Record<string, number>; sfl?: number; tax?: number; fulfilledAt?: number; clearedAt?: number };

/** The farm's open listings and offers that carry an NFT, in the ledger's item keys. */
export function metaTrades(trades: { listings?: Record<string, RawTrade>; offers?: Record<string, RawTrade> } | undefined): Record<string, MetaTrade> {
  const out: Record<string, MetaTrade> = {};
  const take = (kind: MetaTrade["kind"], list?: Record<string, RawTrade>) => {
    for (const [id, t] of Object.entries(list ?? {})) {
      const items: Record<string, number> = {};
      for (const [k, n] of Object.entries(t.items ?? {})) {
        if (t.collection === "wearables") items[W + k] = n;
        else if (t.collection === "buds" || (t.collection === "collectibles" && PLACEABLE.has(k))) items[k] = n;
      }
      if (!Object.keys(items).length || !(Number(t.sfl) > 0)) continue;
      out[id] = { kind, items, sfl: Number(t.sfl), ...(t.tax ? { tax: Number(t.tax) } : {}), ...(t.fulfilledAt ? { done: t.fulfilledAt } : {}) };
    }
  };
  take("listing", trades?.listings);
  take("offer", trades?.offers);
  return out;
}

/** A Bud only counts once both readings list Buds (older readings did not). */
const comparable = (a: FarmMeta, b: FarmMeta, k: string) => !k.startsWith("Bud #") || (!!a.buds && !!b.buds);

export function itemDiff(a: FarmMeta, b: FarmMeta) {
  const gained: Record<string, number> = {}, lost: Record<string, number> = {};
  for (const k of new Set([...Object.keys(a.items), ...Object.keys(b.items)])) {
    if (!comparable(a, b, k)) continue;
    const d = (b.items[k] ?? 0) - (a.items[k] ?? 0);
    if (d > 0) gained[k] = d; else if (d < 0) lost[k] = -d;
  }
  return { gained, lost };
}

const collectionOf = (key: string): NftTrade["collection"] => key.startsWith(W) ? "wearables" : key.startsWith("Bud #") ? "buds" : "collectibles";

/** NFTs only: the ledger's items also hold resources that sell for a few FLOWER (Parsnip…). */
const isNft = (key: string) => key.startsWith(W) || /^Bud #\d+$/.test(key) || PLACEABLE.has(key);

/**
 * The ledger keeps an item only while its floor is at least 20 FL (5 FL for a wearable), so an item
 * priced near that line comes and goes with the market: it is left out. Same threshold as ledger.ts.
 */
const nearThreshold = (key: string, floor: number | undefined) =>
  floor !== undefined && !key.startsWith("Bud #") && floor < (key.startsWith(W) ? 5 : 20) * 1.6;

/**
 * Trades of NFTs between two readings. `rest` is the FLOWER that moved for purchases, sales and spending.
 * `floorOf` gives today's floor of an item (ledger key), to drop items priced near the ledger's threshold
 * and, between readings made before trades were stored, items that came or went without FLOWER to match.
 */
export function tradesBetween(a: FarmMeta, b: FarmMeta, rest: number, floorOf: (key: string) => number | undefined = () => undefined): NftTrade[] {
  const diff = itemDiff(a, b);
  const keep = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).filter(([k]) => isNft(k) && !nearThreshold(k, floorOf(k))));
  const gained = keep(diff.gained), lost = keep(diff.lost);
  // Readings older than this version stored no trades: an item that moved needs FLOWER moving with it.
  const legacy = !a.trades;
  const out: NftTrade[] = [];
  const nGained = Object.keys(gained).length, nLost = Object.keys(lost).length;
  // Between older readings, the FLOWER that moved must cover a quarter of what all the items that came (or went) are worth.
  const worth = (m: Record<string, number>) => Object.entries(m).reduce((s, [k, n]) => s + (floorOf(k) ?? 0) * n, 0) * 0.25;
  const buysOk = !legacy || (rest < 0 && -rest >= worth(gained));
  const sellsOk = !legacy || (rest > 0 && b.soldCount > a.soldCount && rest >= worth(lost));
  const short = b.at - a.at <= ESTIMATE_GAP;
  const closed = (kind: MetaTrade["kind"], key: string): MetaTrade | undefined => {
    for (const [id, t] of Object.entries(a.trades ?? {})) {
      if (t.kind !== kind || !t.items[key]) continue;
      const after = b.trades?.[id];
      if (!after || after.done) return after ?? t;
    }
    // Opened and closed between the two readings.
    for (const [id, t] of Object.entries(b.trades ?? {})) if (t.kind === kind && t.items[key] && t.done && !a.trades?.[id]) return t;
    return undefined;
  };
  const base = (side: NftTrade["side"], key: string, qty: number): NftTrade => ({
    id: `${side}:${key.replace(W, "")}:${b.at}`, at: b.at, side, item: key.replace(W, ""), collection: collectionOf(key), qty: Math.round(qty), rate: b.usd, how: "unknown",
    ...(short ? {} : { after: a.at }),
  });
  for (const [key, qty] of Object.entries(gained)) {
    const t = base("buy", key, qty);
    const offer = closed("offer", key);
    if (offer && Object.keys(offer.items).length === 1) Object.assign(t, { flower: offer.sfl, how: "offer" });
    else if (short && nGained === 1 && nLost === 0 && rest < 0) Object.assign(t, { flower: -rest, how: "estimate" });
    if (!buysOk) continue;
    out.push(t);
  }
  for (const [key, qty] of Object.entries(lost)) {
    const t = base("sell", key, qty);
    const listing = closed("listing", key);
    if (listing && Object.keys(listing.items).length === 1) {
      Object.assign(t, { flower: listing.sfl, net: listing.sfl - (listing.tax ?? listing.sfl * MARKET_TAX), how: "listing" });
      if (listing.done) { t.at = listing.done; t.id = `sell:${t.item}:${listing.done}`; }
    } else if (short && nLost === 1 && nGained === 0 && rest > 0) Object.assign(t, { flower: rest / (1 - MARKET_TAX), net: rest, how: "estimate" });
    if (!sellsOk) continue;
    out.push(t);
  }
  return out;
}

/**
 * Adds new trades to the stored list. A trade already stored (same item and side within two hours)
 * keeps its stored version, so prices corrected by hand stay.
 */
export function mergeTrades(stored: NftTrade[], found: NftTrade[]): NftTrade[] {
  const out = [...stored];
  for (const t of found) {
    const i = out.findIndex((s) => s.item === t.item && s.side === t.side && s.how !== "manual" && Math.abs(s.at - t.at) < 2 * 3_600_000);
    if (i < 0) out.push(t);
    else if (!out[i].edited && rank(t.how) > rank(out[i].how)) out[i] = { ...t, id: out[i].id };
  }
  return out.sort((x, y) => y.at - x.at);
}
const rank = (h: NftTrade["how"]) => ({ unknown: 0, estimate: 1, offer: 2, listing: 2, manual: 3 })[h];

/** The NFT's page on the game's marketplace. */
export function marketUrl(t: Pick<NftTrade, "item" | "collection">): string | undefined {
  const base = "https://sunflower-land.com/play/#/marketplace";
  if (t.collection === "buds") { const id = t.item.match(/#(\d+)/)?.[1]; return id ? `${base}/buds/${id}` : undefined; }
  const id = t.collection === "wearables" ? WEARABLES[t.item] : COLLECTIBLES[t.item];
  return id ? `${base}/${t.collection}/${id}` : undefined;
}

/** Cheapest listing today, in FLOWER. */
export function floorNow(t: Pick<NftTrade, "item" | "collection">, market: Market | undefined): number | undefined {
  if (!market) return undefined;
  if (t.collection === "buds") {
    const id = t.item.match(/#(\d+)/)?.[1];
    const q = id ? market.buds?.[id] : undefined;
    if (q?.floor) return q.floor;
    const floors = Object.values(market.buds ?? {}).map((x) => x.floor ?? 0).filter((f) => f > 0);
    return floors.length ? Math.min(...floors) : undefined;
  }
  return market.nftFloors[t.item] ?? (t.collection === "wearables" ? market.wearableSales?.[t.item] : market.prices[t.item]);
}

/** `floorOf` for tradesBetween, from today's market. */
export const floorOfKey = (market: Market | undefined) => (key: string) =>
  floorNow({ item: key.replace(W, ""), collection: collectionOf(key) }, market);

/** Item name as typed by hand → collection, or undefined when the game has no such NFT. */
export function collectionFor(name: string): NftTrade["collection"] | undefined {
  if (/^Bud #\d+$/.test(name)) return "buds";
  if (WEARABLES[name]) return "wearables";
  if (COLLECTIBLES[name]) return "collectibles";
  return undefined;
}

/** Every NFT name the game knows, for the hand entry's suggestions. */
export const NFT_NAMES = [...new Set([...Object.keys(WEARABLES), ...ids.placeable])].sort();
