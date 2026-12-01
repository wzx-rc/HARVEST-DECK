import type { CategoryKey, Line, Market, Report } from "./engine";
import type { Farm, Placed } from "./farm";

/**
 * Pet shrines: temporary collectibles that last 7 days and can be extended 7 days at a time,
 * each week paid with the same recipe (pets.ts → PET_SHRINES, collectibleExtension.ts → getExtensionCost).
 * Their boosts are speed boosts (boostWindows.ts): the engine reads measured activity, which already
 * includes them, so a shrine's gain is the share of its lines' income it makes possible:
 * 1 − 1/speed, assuming you collect as soon as it is ready.
 */
export const SHRINE_WEEK = 7 * 86_400_000;

type Pick = (cat: CategoryKey, l: Line) => boolean;
interface Target { label: string; cat: CategoryKey; pick?: Pick; speed: number }
export interface ShrineDef { effect: string; recipe: Record<string, number>; targets: Target[]; /** Feed saved on these animal lines (Collie: ×0.95). */ feedSave?: { lines: string[]; m: number } }

const SPEED = 1.35;
const isMachine = (l: Line) => l.key.startsWith("machine");
const lineIs = (...keys: string[]): Pick => (_c, l) => keys.includes(l.key);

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
};

export interface ShrinePart { label: string; perDay: number }
export interface ShrineRun {
  name: string;
  effect: string;
  start: number;
  end: number;
  /** Weeks paid: the first craft plus each extension. */
  weeks: number;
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

export function shrineRuns(farm: Farm, report: Report, market: Market, now: number): ShrineRun[] {
  const out: ShrineRun[] = [];
  for (const [name, def] of Object.entries(SHRINES)) {
    for (const p of placements(farm, name)) {
      if (!p.coordinates || p.removedAt || !p.createdAt) continue;
      const start = p.createdAt, end = start + SHRINE_WEEK + (p.extendedMs ?? 0);
      const weeks = Math.round((end - start) / SHRINE_WEEK);
      const parts: ShrinePart[] = def.targets.map((t) => {
        const c = report.categories[t.cat];
        const net = c.lines.filter((l) => !t.pick || t.pick(t.cat, l)).reduce((a, l) => a + l.net, 0);
        return { label: t.label, perDay: net * (1 - 1 / t.speed) };
      });
      if (def.feedSave) {
        const feed = report.categories.animals.lines.filter((l) => def.feedSave!.lines.includes(l.key)).reduce((a, l) => a + l.cost, 0);
        if (feed > 0) parts.push({ label: "Nourriture économisée", perDay: (feed / def.feedSave.m) * (1 - def.feedSave.m) });
      }
      const perDay = parts.reduce((a, x) => a + x.perDay, 0);
      const recipeCost = Object.entries(def.recipe).reduce((a, [k, n]) => a + n * (market.prices[k] ?? 0), 0);
      const days = (end - start) / 86_400_000, elapsed = Math.min(days, Math.max(0, (now - start) / 86_400_000));
      // Weeks already paid for by now: the shrine was crafted, then extended while active.
      const cost = recipeCost * weeks;
      out.push({
        name, effect: def.effect, start, end, weeks, days, elapsed, active: now < end, parts, perDay, recipeCost, cost,
        gainSoFar: perDay * elapsed, gainTotal: perDay * days, netSoFar: perDay * elapsed - cost, netTotal: perDay * days - cost,
      });
    }
  }
  return out.sort((a, b) => b.netTotal - a.netTotal);
}
