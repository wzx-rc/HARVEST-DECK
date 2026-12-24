import { Engine, type Market, type Rates, type Report } from "./engine";
import type { Farm } from "./farm";
import { COINS_PER_FLOWER } from "./gameData";
import { shrineRuns, type ShrineRun } from "./shrines";

/**
 * "Inferno": what to do with Sunstones and Obsidian.
 * - Buy (buyResource.ts RESOURCE_NODE_PRICES): a new node for Sunstones, price + bought × increase.
 * - Upgrade (resources.ts ADVANCED_RESOURCES, upgradeRock.ts): 4 nodes + Obsidian + coins make one node
 *   worth 4 (RESOURCE_MULTIPLIER), same recovery time, plus a flat bonus on each harvest after the
 *   multiplier (chop.ts, stoneMine.ts, ironMine.ts, mineGold.ts): tier 2 +0.5, tier 3 +2.5 (+0.5 over 4 tier 2).
 * - 3 Obsidian = 1 Sunstone (exchangeObsidian.ts OBSIDIAN_PRICE).
 */
export const OBSIDIAN_PER_SUNSTONE = 3;

export const NODE_PRICES: Record<string, { price: number; increase: number; fr: string }> = {
  "Crop Plot": { price: 3, increase: 2, fr: "Parcelle" },
  Tree: { price: 4, increase: 3, fr: "Arbre" },
  "Stone Rock": { price: 4, increase: 3, fr: "Rocher de pierre" },
  "Fruit Patch": { price: 5, increase: 5, fr: "Carré de fruits" },
  "Iron Rock": { price: 7, increase: 5, fr: "Rocher de fer" },
  "Gold Rock": { price: 10, increase: 6, fr: "Rocher d'or" },
  "Crimstone Rock": { price: 20, increase: 20, fr: "Rocher de crimstone" },
  "Flower Bed": { price: 30, increase: 25, fr: "Parterre + ruche" },
  "Oil Reserve": { price: 40, increase: 20, fr: "Réserve de pétrole" },
  "Lava Pit": { price: 40, increase: 40, fr: "Lava Pit" },
};

type Group = "trees" | "stones" | "iron" | "gold";
export const UPGRADES: { name: string; fr: string; from: string; obsidian: number; coins: number; group: Group; tier: 2 | 3 }[] = [
  { name: "Ancient Tree", fr: "Arbre ancien", from: "Tree", obsidian: 3, coins: 25_000, group: "trees", tier: 2 },
  { name: "Sacred Tree", fr: "Arbre sacré", from: "Ancient Tree", obsidian: 5, coins: 50_000, group: "trees", tier: 3 },
  { name: "Fused Stone Rock", fr: "Pierre fusionnée", from: "Stone Rock", obsidian: 5, coins: 50_000, group: "stones", tier: 2 },
  { name: "Reinforced Stone Rock", fr: "Pierre renforcée", from: "Fused Stone Rock", obsidian: 10, coins: 100_000, group: "stones", tier: 3 },
  { name: "Refined Iron Rock", fr: "Fer raffiné", from: "Iron Rock", obsidian: 10, coins: 100_000, group: "iron", tier: 2 },
  { name: "Tempered Iron Rock", fr: "Fer trempé", from: "Refined Iron Rock", obsidian: 15, coins: 200_000, group: "iron", tier: 3 },
  { name: "Pure Gold Rock", fr: "Or pur", from: "Gold Rock", obsidian: 15, coins: 200_000, group: "gold", tier: 2 },
  { name: "Prime Gold Rock", fr: "Or suprême", from: "Pure Gold Rock", obsidian: 20, coins: 350_000, group: "gold", tier: 3 },
];

/** Resource each group yields and the activity counter of each node kind (farmActivity). */
const RESOURCE: Record<Group, string> = { trees: "Wood", stones: "Stone", iron: "Iron", gold: "Gold" };
const COUNTER: Record<string, string> = {
  Tree: "Basic Tree Chopped", "Ancient Tree": "Ancient Tree Chopped", "Sacred Tree": "Sacred Tree Chopped",
  "Stone Rock": "Stone Rock Mined", "Fused Stone Rock": "Fused Stone Rock Mined", "Reinforced Stone Rock": "Reinforced Stone Rock Mined",
  "Iron Rock": "Iron Rock Mined", "Refined Iron Rock": "Refined Iron Rock Mined", "Tempered Iron Rock": "Tempered Iron Rock Mined",
  "Gold Rock": "Gold Rock Mined", "Pure Gold Rock": "Pure Gold Rock Mined", "Prime Gold Rock": "Prime Gold Rock Mined",
};
/** Extra yield of each harvest of the merged node over the 4 it replaces. */
const TIER_BONUS = { 2: 0.5, 3: 2.5 - 4 * 0.5 };

const BASE_NAME: Record<string, string> = { trees: "Tree", stones: "Stone Rock", iron: "Iron Rock", gold: "Gold Rock" };

export interface BuyOption {
  name: string; fr: string;
  /** Sunstones for the next one. */
  price: number;
  /** FLOWER per day one more node brings, at today's pace; undefined when not priced. */
  perDay?: number;
  perSunstone?: number;
  affordable: boolean;
  note?: string;
}

export interface UpgradeOption {
  name: string; fr: string; from: string; obsidian: number; coins: number;
  /** Nodes of the lower tier you have (placed or not). */
  have: number;
  /** FLOWER: Obsidian at its making cost, coins at the bank rate. */
  cost: number;
  ready: boolean;
  /** Extra resource per harvest, harvests per day of one node, and the FLOWER per day it adds. */
  bonus: number;
  harvests: number;
  perDay: number;
  /** Days for the gain to pay the cost. */
  payback: number;
}

export interface Inferno {
  sunstones: number;
  obsidian: number;
  obsidianPrice: number;
  /** What one Obsidian costs to make in a Lava Pit (ingredients). */
  obsidianCost: number;
  /** Obsidian collected per day, at today's pace. */
  obsidianPerDay: number;
  coins: number;
  buys: BuyOption[];
  upgrades: UpgradeOption[];
  shrines: ShrineRun[];
}

/** Placed nodes of a kind, by name. */
function nodesByName(farm: Farm, group: "trees" | "stones" | "iron" | "gold"): Record<string, { count: number; units: number }> {
  const out: Record<string, { count: number; units: number }> = {};
  for (const n of Object.values((farm as any)[group] ?? {}) as { name?: string; multiplier?: number }[]) {
    const k = n.name ?? BASE_NAME[group];
    out[k] ??= { count: 0, units: 0 };
    out[k].count++;
    out[k].units += n.multiplier ?? 1;
  }
  return out;
}

const units = (farm: Farm, group: "trees" | "stones" | "iron" | "gold") =>
  Object.values(nodesByName(farm, group)).reduce((a, n) => a + n.units, 0);
const count = (o: unknown) => Object.keys((o as object) ?? {}).length;

export function inferno(farm: Farm, rates: Rates, market: Market, now: number, report?: Report): Inferno {
  const e = new Engine(farm, rates, market);
  const r = report ?? e.report();
  const inv = (k: string) => Number(farm.inventory?.[k] ?? 0);
  const bought = (k: string) => (farm as any).farmActivity?.[`${k} Bought`] ?? 0;
  const line = (cat: keyof Report["categories"], key: string) => r.categories[cat].lines.find((l) => l.key === key)?.net;
  const plotNet = r.categories.crops.lines.filter((l) => !l.key.startsWith("machine")).reduce((a, l) => a + l.net, 0);

  const per: Record<string, { perDay?: number; note?: string }> = {
    "Crop Plot": { perDay: plotNet / Math.max(1, count(farm.crops)) },
    Tree: { perDay: r.categories.wood.net / Math.max(1, units(farm, "trees")), note: "Money Tree compris" },
    "Stone Rock": { perDay: (line("minerals", "Stone") ?? 0) / Math.max(1, units(farm, "stones")) },
    "Iron Rock": { perDay: (line("minerals", "Iron") ?? 0) / Math.max(1, units(farm, "iron")) },
    "Gold Rock": { perDay: (line("minerals", "Gold") ?? 0) / Math.max(1, units(farm, "gold")) },
    "Fruit Patch": { perDay: r.categories.fruits.net / Math.max(1, count((farm as any).fruitPatches)) },
    "Crimstone Rock": { perDay: (line("minerals", "Crimstone") ?? 0) / Math.max(1, count(farm.crimstones)) },
    "Flower Bed": { perDay: r.categories.honey.net / Math.max(1, count((farm as any).beehives)), note: "miel seulement" },
    "Oil Reserve": { note: "pétrole non vendable, non chiffré" },
    "Lava Pit": { note: "Obsidian limitée à 1 vente par semaine" },
  };
  const sunstones = inv("Sunstone");
  const buys: BuyOption[] = Object.entries(NODE_PRICES).map(([name, p]) => {
    const price = p.price + bought(name) * p.increase;
    const v = per[name] ?? {};
    return { name, fr: p.fr, price, perDay: v.perDay, perSunstone: v.perDay !== undefined ? v.perDay / price : undefined, affordable: sunstones >= price, note: v.note };
  }).sort((a, b) => (b.perSunstone ?? -Infinity) - (a.perSunstone ?? -Infinity));

  const obsidianCost = e.obsidianCost();
  const upgrades: UpgradeOption[] = UPGRADES.map((u) => {
    const nodes = nodesByName(farm, u.group);
    const have = nodes[u.from]?.count ?? 0;
    const cost = u.obsidian * obsidianCost + u.coins / COINS_PER_FLOWER;
    // Harvests per day of one node: measured on the lower tier, else on the basic nodes of the group.
    const per = (k: string) => (nodes[k]?.count ? Math.max(0, rates[COUNTER[k]] ?? 0) / nodes[k].count : 0);
    const harvests = per(u.from) || per(BASE_NAME[u.group]);
    const bonus = TIER_BONUS[u.tier];
    const perDay = bonus * harvests * (market.prices[RESOURCE[u.group]] ?? 0);
    return { ...u, have, cost, bonus, harvests, perDay, payback: perDay > 0 ? cost / perDay : Infinity,
      ready: have >= 4 && inv("Obsidian") >= u.obsidian && Number(farm.coins ?? 0) >= u.coins };
  }).sort((a, b) => a.payback - b.payback);

  return {
    sunstones, obsidian: inv("Obsidian"), obsidianPrice: market.prices["Obsidian"] ?? 0, obsidianCost,
    obsidianPerDay: Math.max(0, rates["Obsidian Collected"] ?? 0), coins: Number(farm.coins ?? 0),
    buys, upgrades, shrines: shrineRuns(farm, r, market, now, rates).filter((s) => s.active),
  };
}

export interface PlanStep { title: string; detail: string; ready: boolean; perDay?: number }

/**
 * The order to follow: the upgrade that pays back fastest among those you have the nodes for
 * (cheap in Obsidian), then the best node to buy, then the next upgrade of the same chain.
 */
export function infernoPlan(x: Inferno): PlanStep[] {
  const steps: PlanStep[] = [];
  const up = x.upgrades.find((u) => u.have >= 4 && u.perDay > 0);
  if (up) {
    steps.push({
      title: `Upgrade ${up.fr}`,
      detail: `${fmt2(x.obsidian)}/${up.obsidian} Obsidian · ${Math.round(x.coins).toLocaleString("fr-FR")}/${up.coins.toLocaleString("fr-FR")} coins · 4 ${up.from} sur ${up.have}`,
      ready: x.obsidian >= up.obsidian && x.coins >= up.coins, perDay: up.perDay,
    });
  }
  const buy = x.buys.find((b) => (b.perDay ?? 0) > 0);
  if (buy) {
    const obsAfter = Math.max(0, x.obsidian - (up && steps[0].ready ? up.obsidian : 0));
    const missing = Math.max(0, buy.price - x.sunstones);
    steps.push({
      title: `Buy ${buy.fr}`,
      detail: `${x.sunstones}/${buy.price} Sunstones${missing ? ` · il en manque ${missing}, soit ${missing * OBSIDIAN_PER_SUNSTONE} Obsidian à échanger (tu en as ${fmt2(obsAfter)} après l'étape d'avant)` : ""}`,
      ready: missing === 0, perDay: buy.perDay,
    });
  }
  const next = up && x.upgrades.find((u) => u.from === up.name);
  if (next) {
    const have = next.have + 1;
    steps.push({
      title: `Upgrade ${next.fr}`,
      detail: `${Math.min(have, 4)}/4 ${next.from} (avec celui de l'étape 1) · ${next.obsidian} Obsidian · ${next.coins.toLocaleString("fr-FR")} coins`,
      ready: false, perDay: next.perDay,
    });
  }
  return steps;
}

const fmt2 = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
