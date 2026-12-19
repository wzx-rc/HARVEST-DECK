import type { CategoryKey, Line, Market, Rates, Report } from "./engine";
import type { Farm, Placed } from "./farm";

/**
 * Pet shrines: temporary collectibles that last 7 days and can be extended 7 days at a time,
 * each week paid with the same recipe (pets.ts → PET_SHRINES, collectibleExtension.ts → getExtensionCost).
 * Their boosts are speed boosts (boostWindows.ts): the engine reads measured activity, which already
 * includes them, so a shrine's gain is the share of its lines' income it makes possible:
 * 1 − 1/speed, assuming you collect as soon as it is ready.
 */
export const SHRINE_WEEK = 7 * 86_400_000;
/** How long one recipe keeps a shrine running (collectibleBuilt.ts → EXPIRY_COOLDOWNS): 7 days, with exceptions. */
export const SHRINE_DURATION: Record<string, number> = { "Legendary Shrine": 86_400_000, "Obsidian Shrine": 14 * 86_400_000, "Trading Shrine": 30 * 86_400_000 };
export const shrineDuration = (name: string) => SHRINE_DURATION[name] ?? SHRINE_WEEK;

type Pick = (cat: CategoryKey, l: Line) => boolean;
interface Target { label: string; cat: CategoryKey; pick?: Pick; speed: number }
export interface ShrineDef {
  effect: string; recipe: Record<string, number>; targets: Target[];
  /** Feed saved on these animal lines (Collie: ×0.95). */ feedSave?: { lines: string[]; m: number };
  /** Gains that are not a speed: Legendary Shrine's +1 per harvest. */ yields?: (c: YieldContext) => ShrinePart[];
}
export interface YieldContext { farm: Farm; report: Report; rates: Rates; market: Market }

const SPEED = 1.35;
const isMachine = (l: Line) => l.key.startsWith("machine");
const lineIs = (...keys: string[]): Pick => (_c, l) => keys.includes(l.key);
const rate = (r: Rates, k: string) => Math.max(0, r[k] ?? 0);

/**
 * Legendary Shrine: +1 on each plot harvest (harvest.ts), fruit pick (fruitHarvested.ts), tree chop and stone mined,
 * the last two before the node's multiplier (chop.ts, stoneMine.ts). Flowers and the 2× cooking are not priced.
 */
function legendaryYields({ farm, report, rates, market }: YieldContext): ShrinePart[] {
  const price = (k: string) => market.prices[k] ?? 0;
  const part = (label: string, how: HowRow[]): ShrinePart =>
    ({ label, perDay: how.reduce((x, h) => x + h.actions * h.per * h.price, 0), how: how.filter((h) => h.actions * h.per * h.price > 0.005) });
  const crops = report.categories.crops.lines.filter((l) => !isMachine(l))
    .map((l) => ({ what: l.label, unit: "parcelles", actions: rate(rates, `${l.key} Planted`), per: 1, item: l.key, price: price(l.key) }));
  const fruits = report.categories.fruits.lines
    .map((l) => ({ what: l.label, unit: "récoltes", actions: rate(rates, `${l.key} Harvested`), per: 1, item: l.key, price: price(l.key) }));
  const kinds = (nodes: Record<string, { name?: string; multiplier?: number }> | undefined, base: string) => {
    const m = new Map<string, number>([[base, 1]]);
    for (const n of Object.values(nodes ?? {})) m.set(n.name ?? base, n.multiplier ?? 1);
    return m;
  };
  const TREE_FR: Record<string, string> = { Tree: "Arbres", "Ancient Tree": "Arbres anciens", "Sacred Tree": "Arbres sacrés" };
  const STONE_FR: Record<string, string> = { "Stone Rock": "Rochers", "Fused Stone Rock": "Rochers fusionnés", "Reinforced Stone Rock": "Rochers renforcés" };
  const wood = [...kinds(farm.trees, "Tree")].map(([name, mult]) =>
    ({ what: TREE_FR[name] ?? name, unit: "coupes", actions: rate(rates, `${name === "Tree" ? "Basic Tree" : name} Chopped`), per: mult, item: "Wood", price: price("Wood") }));
  const stone = [...kinds(farm.stones, "Stone Rock")].map(([name, mult]) =>
    ({ what: STONE_FR[name] ?? name, unit: "minages", actions: rate(rates, `${name} Mined`), per: mult, item: "Stone", price: price("Stone") }));
  return [part("Cultures", crops), part("Fruits", fruits), part("Bois", wood), part("Pierre", stone)].filter((p) => p.perDay > 0.005);
}

export const SHRINES: Record<string, ShrineDef> = {
  "Sparrow Shrine": {
    effect: "Cultures des parcelles 1,35× plus rapides",
    recipe: { Acorn: 15, "Wild Grass": 10, Ruffroot: 10 },
    targets: [{ label: "Cultures (parcelles)", cat: "crops", pick: (_c, l) => !isMachine(l), speed: SPEED }],
  },
  "Collie Shrine": {
    effect: "Vaches et moutons dorment 1,35× moins, −5 % de nourriture",
    recipe: { Acorn: 15, "Frost Pebble": 10, "Chewed Bone": 10 },
    targets: [
      { label: "Moutons", cat: "animals", pick: lineIs("Sheep"), speed: SPEED },
      { label: "Vaches", cat: "animals", pick: lineIs("Cow"), speed: SPEED },
    ],
    feedSave: { lines: ["Sheep", "Cow"], m: 0.95 },
  },
  "Badger Shrine": {
    effect: "Arbres et pierre repoussent 1,35× plus vite",
    recipe: { Acorn: 15, Dewberry: 10, "Heart leaf": 10 },
    targets: [
      { label: "Bois", cat: "wood", speed: SPEED },
      { label: "Pierre", cat: "minerals", pick: lineIs("Stone"), speed: SPEED },
    ],
  },
  "Mole Shrine": {
    effect: "Fer, or et crimstone repoussent 1,35× plus vite",
    recipe: { Acorn: 15, Dewberry: 10, Ribbon: 10 },
    targets: [
      { label: "Or", cat: "minerals", pick: lineIs("Gold"), speed: SPEED },
      { label: "Fer", cat: "minerals", pick: lineIs("Iron"), speed: SPEED },
      { label: "Crimstone", cat: "minerals", pick: lineIs("Crimstone"), speed: SPEED },
    ],
  },
  "Tortoise Shrine": {
    effect: "Serre 1,5× plus rapide, Crop Machine −10 % de temps",
    recipe: { Acorn: 15, "Wild Grass": 10, "Chewed Bone": 10 },
    targets: [
      { label: "Serre", cat: "greenhouse", speed: 1.5 },
      { label: "Crop Machine", cat: "crops", pick: (_c, l) => l.key.startsWith("machine:"), speed: 1 / 0.9 },
    ],
  },
  "Toucan Shrine": {
    effect: "Fruits 1,35× plus rapides",
    recipe: { Acorn: 15, "Heart leaf": 10, "Frost Pebble": 10 },
    targets: [{ label: "Fruits", cat: "fruits", speed: SPEED }],
  },
  "Bantam Shrine": {
    effect: "Poules dorment 1,35× moins, −5 % de nourriture",
    recipe: { Acorn: 15, Ruffroot: 10, Dewberry: 10 },
    targets: [{ label: "Poules", cat: "animals", pick: lineIs("Chicken"), speed: SPEED }],
    feedSave: { lines: ["Chicken"], m: 0.95 },
  },
  "Bear Shrine": {
    effect: "Miel +0,5 de vitesse de production, +20 % d'essaims",
    recipe: { Acorn: 15, "Chewed Bone": 10, Ruffroot: 10 },
    targets: [{ label: "Miel", cat: "honey", speed: 1.5 }],
  },
  "Legendary Shrine": {
    effect: "+1 par récolte : cultures, fruits, bois, pierre, fleurs ; cuisine 2× plus rapide",
    recipe: { Obsidian: 1, Moonfur: 10, Acorn: 15 },
    targets: [],
    yields: legendaryYields,
  },
};

/** Shrines the app cannot price on this farm, with what they do. */
export const UNPRICED_SHRINES: Record<string, string> = {
  "Boar Shrine": "Cuisine 1,25× plus rapide",
  "Moth Shrine": "Fleurs 1,35× plus rapides, 20 % de chance de +1 fleur",
  "Stag Shrine": "Pétrole 1,35× plus rapide, +15 pétrole tous les 3 forages",
  "Fox Shrine": "Crafting Box 1,35× plus rapide, 10 % de chance de fabrication instantanée",
  "Hound Shrine": "+100 XP de pet par demande de nourriture",
  "Trading Shrine": "Taxe de vente des ressources −2,5 %",
  "Obsidian Shrine": "Récolte, plantation et engrais en masse (confort, pas de gain)",
};

/** One line of a yield gain: actions per day × units per action × price. */
export interface HowRow { what: string; unit: string; actions: number; per: number; item: string; price: number }
export interface ShrinePart { label: string; perDay: number; how?: HowRow[] }
export interface ShrineRun {
  name: string;
  effect: string;
  start: number;
  end: number;
  /** Weeks paid: the first craft plus each extension. */
  weeks: number;
  /** How long one recipe lasts, in ms. */
  period: number;
  days: number;
  /** Days already behind it (≤ days). */
  elapsed: number;
  active: boolean;
  parts: ShrinePart[];
  /** FLOWER per day it brings while active. */
  perDay: number;
  /** FLOWER for one week's recipe, at today's prices. */
  recipeCost: number;
  cost: number;
  gainSoFar: number;
  gainTotal: number;
  netSoFar: number;
  netTotal: number;
}

const placements = (farm: Farm, name: string): (Placed & { createdAt?: number; extendedMs?: number; removedAt?: number })[] =>
  [farm.collectibles?.[name], farm.home?.collectibles?.[name], farm.interior?.ground?.collectibles?.[name], farm.interior?.level_one?.collectibles?.[name]]
    .flatMap((l) => (l ?? []) as never[]);

const recipeCostOf = (def: ShrineDef, market: Market) => Object.entries(def.recipe).reduce((a, [k, n]) => a + n * (market.prices[k] ?? 0), 0);

export function shrineRuns(farm: Farm, report: Report, market: Market, now: number, rates: Rates = {}): ShrineRun[] {
  const out: ShrineRun[] = [];
  for (const [name, def] of Object.entries(SHRINES)) {
    for (const p of placements(farm, name)) {
      if (!p.coordinates || p.removedAt || !p.createdAt) continue;
      const period = shrineDuration(name);
      const start = p.createdAt, end = start + period + (p.extendedMs ?? 0);
      const weeks = Math.round((end - start) / period);
      const parts: ShrinePart[] = def.targets.map((t) => {
        const c = report.categories[t.cat];
        const net = c.lines.filter((l) => !t.pick || t.pick(t.cat, l)).reduce((a, l) => a + l.net, 0);
        return { label: t.label, perDay: net * (1 - 1 / t.speed) };
      });
      if (def.feedSave) {
        const feed = report.categories.animals.lines.filter((l) => def.feedSave!.lines.includes(l.key)).reduce((a, l) => a + l.cost, 0);
        if (feed > 0) parts.push({ label: "Nourriture économisée", perDay: (feed / def.feedSave.m) * (1 - def.feedSave.m) });
      }
      if (def.yields) parts.push(...def.yields({ farm, report, rates, market }));
      const perDay = parts.reduce((a, x) => a + x.perDay, 0);
      const recipeCost = recipeCostOf(def, market);
      const days = (end - start) / 86_400_000, elapsed = Math.min(days, Math.max(0, (now - start) / 86_400_000));
      // Weeks already paid for by now: the shrine was crafted, then extended while active.
      const cost = recipeCost * weeks;
      out.push({
        name, effect: def.effect, start, end, weeks, period, days, elapsed, active: now < end, parts, perDay, recipeCost, cost,
        gainSoFar: perDay * elapsed, gainTotal: perDay * days, netSoFar: perDay * elapsed - cost, netTotal: perDay * days - cost,
      });
    }
  }
  return out.sort((a, b) => b.netTotal - a.netTotal);
}

export interface ShrineIdea {
  name: string;
  effect: string;
  parts: ShrinePart[];
  /** FLOWER per day it would bring, at your measured pace. */
  perDay: number;
  /** FLOWER for one recipe, at today's prices. */
  recipeCost: number;
  recipe: { item: string; qty: number; price: number }[];
  /** How long one recipe lasts, in ms. */
  period: number;
  /** Recipes paid over a week (7 for a 24 h shrine). */
  perWeek: number;
  /** One week: gain minus the recipes it takes. */
  netWeek: number;
}

/**
 * Shrines that are not running now, priced for one week. Speed shrines: measured activity does not include them,
 * so a 1.35× speed adds 35 % of the lines' net income (if you collect as soon as it is ready).
 */
export function shrineIdeas(farm: Farm, report: Report, market: Market, now: number, rates: Rates): ShrineIdea[] {
  const running = new Set(shrineRuns(farm, report, market, now, rates).filter((r) => r.active).map((r) => r.name));
  const out: ShrineIdea[] = [];
  for (const [name, def] of Object.entries(SHRINES)) {
    if (running.has(name)) continue;
    const parts: ShrinePart[] = def.targets.map((t) => {
      const net = report.categories[t.cat].lines.filter((l) => !t.pick || t.pick(t.cat, l)).reduce((a, l) => a + l.net, 0);
      return { label: t.label, perDay: net * (t.speed - 1) };
    });
    if (def.feedSave) {
      const feed = report.categories.animals.lines.filter((l) => def.feedSave!.lines.includes(l.key)).reduce((a, l) => a + l.cost, 0);
      if (feed > 0) parts.push({ label: "Nourriture économisée", perDay: feed * (1 - def.feedSave.m) });
    }
    if (def.yields) parts.push(...def.yields({ farm, report, rates, market }));
    const perDay = parts.reduce((a, x) => a + x.perDay, 0);
    const recipeCost = recipeCostOf(def, market);
    const recipe = Object.entries(def.recipe).map(([item, qty]) => ({ item, qty, price: market.prices[item] ?? 0 }));
    const period = shrineDuration(name), perWeek = SHRINE_WEEK / period;
    out.push({ name, effect: def.effect, parts, perDay, recipeCost, recipe, period, perWeek, netWeek: perDay * 7 - recipeCost * perWeek });
  }
  return out.sort((a, b) => b.netWeek - a.netWeek);
}
