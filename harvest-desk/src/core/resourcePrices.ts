import type { Market } from "./engine";

/** Resources Wzx sells, in the order of the "Prix des ressources" tab, with the app icon to fall back on. */
export const TRACKED: { name: string; fr: string; icon: string }[] = [
  { name: "Wheat", fr: "Blé", icon: "wheat" },
  { name: "Yam", fr: "Yam", icon: "wheat" },
  { name: "Rice", fr: "Riz", icon: "rice" },
  { name: "Wood", fr: "Bois", icon: "wood" },
  { name: "Stone", fr: "Pierre", icon: "pick" },
  { name: "Iron", fr: "Fer", icon: "iron" },
  { name: "Gold", fr: "Or", icon: "gold" },
  { name: "Crimstone", fr: "Crimstone", icon: "crim" },
  { name: "Obsidian", fr: "Obsidian", icon: "crim" },
  { name: "Wool", fr: "Laine", icon: "sheep" },
  { name: "Merino Wool", fr: "Laine mérinos", icon: "sheep" },
  { name: "Milk", fr: "Lait", icon: "sheep" },
  { name: "Honey", fr: "Miel", icon: "honey" },
];

/** Today's FLOWER price of each tracked resource (latest sale, else floor). */
export function trackedPrices(market: Market): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { name } of TRACKED) if (market.prices[name] > 0) out[name] = market.prices[name];
  return out;
}

export interface PricePoint { at: number; prices: Record<string, number> }

/** One resource over the last `days` (Infinity = everything), oldest first, with its change. */
export function priceSeries(points: PricePoint[], name: string, days: number, now: number) {
  const from = now - days * 86_400_000;
  const pts = points.filter((p) => p.at >= from && p.prices[name] > 0).sort((a, b) => a.at - b.at).map((p) => ({ at: p.at, v: p.prices[name] }));
  const first = pts[0]?.v, last = pts[pts.length - 1]?.v;
  const change = first && last ? (last - first) / first : null;
  const vals = pts.map((p) => p.v);
  return { pts, last: last ?? null, change, min: vals.length ? Math.min(...vals) : null, max: vals.length ? Math.max(...vals) : null };
}
