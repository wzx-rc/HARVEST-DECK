import cookables from "./data/cookables.json";
import type { Market } from "./engine";
import { type Farm, FarmView } from "./farm";

/**
 * Bumpkin XP: levels (lib/level.ts) and the best food to cook for XP, from the game's COOKABLES
 * (types/consumables.ts, game commit 4f55991) and getFoodExpBoost (expansion/lib/boosts.ts).
 */
export interface Cookable { building: string; xp: number; sec: number; cake?: boolean; ing: Record<string, number> }
export const COOKABLES = cookables as Record<string, Cookable>;
/** Chapter Crop Week recipes (chapterCropWeek.ts): only cookable during their event week, gone after. */
export const RETIRED = new Set(["Saltbite", "Crystal Cookie"]);

// ---- Levels -----------------------------------------------------------------------------------

/** LEVEL_EXPERIENCE[150]: the XP where ascension bands start. */
export const XP_150 = 94_333_905;
const LEVELS_PER_ASCENSION = 50;
const LEVEL_UPS = LEVELS_PER_ASCENSION - 1;
const TOTAL_WEIGHT = LEVEL_UPS + 0.03 * ((LEVEL_UPS * LEVELS_PER_ASCENSION) / 2);

export const bandXp = (a: number) => Math.round((50_000_000 * 1.45 ** (a - 1)) / 5_000_000) * 5_000_000;
export const levelXp = (a: number, n: number) => (bandXp(a) * (1 + 0.03 * n)) / TOTAL_WEIGHT;
export const ascensionBaseline = (a: number) => {
  let xp = XP_150;
  for (let b = 1; b < a; b++) xp += bandXp(b);
  return xp;
};

export interface Level {
  ascension: number;
  /** Level inside the ascension band, 1 to 50. */
  level: number;
  progress: number;
  /** XP of the whole current level. */
  span: number;
  /** XP still needed for the next level. */
  toNext: number;
  /** XP of each of the next levels, starting with the current one. */
  next: number[];
}

/** Same as the game's getAscensionLevel, for ascension 1 and up. */
export function ascensionLevel(experience: number, ascension: number): Level {
  const base = ascensionBaseline(ascension);
  let level = 1, start = base;
  for (let n = 1; n < LEVEL_UPS; n++) {
    const s = start + levelXp(ascension, n);
    if (experience >= s) { level = n + 1; start = s; } else break;
  }
  const span = levelXp(ascension, level);
  const progress = Math.max(0, experience - start);
  const next: number[] = [];
  for (let n = level; n < Math.min(level + 5, LEVELS_PER_ASCENSION); n++) next.push(levelXp(ascension, n));
  return { ascension, level, progress, span, toNext: Math.max(0, span - progress), next };
}

// ---- XP boosts ----------------------------------------------------------------------------------

/** XP skill ranks (bumpkinSkills.ts SKILL_RANKS). */
const RANKS: Record<string, number[]> = {
  "Munching Mastery": [0.05, 0.075, 0.1],
  "Juicy Boost": [0.1, 0.2, 0.3],
  "Drive-Through Deli": [0.15, 0.2, 0.25],
  "Buzzworthy Treats": [0.1, 0.2, 0.3],
};

export type BoostKind = "collectible" | "wearable" | "skill" | "vip" | "faction";
export interface XpBoost {
  name: string;
  kind: BoostKind;
  /** Short French description of what it boosts. */
  what: string;
  /** XP multiplier on the foods it applies to. */
  mul: number;
  /** Flat XP added (Swiss Whiskers). */
  plus?: number;
  applies: (name: string, c: Cookable) => boolean;
}

const all = () => true;
const isCake = (_: string, c: Cookable) => !!c.cake;
const shack = (_: string, c: Cookable) => c.building === "Smoothie Shack";
const deli = (_: string, c: Cookable) => c.building === "Deli";
const honey = (_: string, c: Cookable) => "Honey" in c.ing;
const cheese = (_: string, c: Cookable) => "Cheese" in c.ing;

/** Every food XP boost of the game for cooked food (fish eaten raw aside), in the game's order. */
export function xpBoosts(rank: (skill: string) => number = () => 1): XpBoost[] {
  const sk = (name: string, what: string, applies: XpBoost["applies"]): XpBoost =>
    ({ name, kind: "skill", what, mul: 1 + RANKS[name][Math.max(1, rank(name)) - 1], applies });
  return [
    { name: "Golden Spatula", kind: "wearable", what: "toute la nourriture", mul: 1.1, applies: all },
    { name: "Blossombeard", kind: "collectible", what: "toute la nourriture", mul: 1.1, applies: all },
    { name: "Pan", kind: "wearable", what: "toute la nourriture", mul: 1.25, applies: all },
    { name: "Observatory", kind: "collectible", what: "toute la nourriture", mul: 1.05, applies: all },
    { name: "Grain Grinder", kind: "collectible", what: "les gâteaux", mul: 1.2, applies: isCake },
    { name: "Giant Truffle", kind: "collectible", what: "Smoothie Shack et Deli ×1,6, le reste ×1,3", mul: 1.3, applies: all },
    { name: "VIP", kind: "vip", what: "toute la nourriture", mul: 1.1, applies: all },
    { name: "Hungry Hare", kind: "collectible", what: "Fermented Carrots", mul: 2, applies: (n) => n === "Fermented Carrots" },
    sk("Munching Mastery", "toute la nourriture", all),
    sk("Juicy Boost", "les jus (Smoothie Shack)", shack),
    sk("Drive-Through Deli", "le Deli", deli),
    sk("Buzzworthy Treats", "les plats au miel", honey),
    { name: "Swiss Whiskers", kind: "collectible", what: "+500 XP sur les plats au fromage", mul: 1, plus: 500, applies: cheese },
  ];
}

/** Giant Truffle gives ×1.6 on Smoothie Shack and Deli food, ×1.3 on the rest. */
const boostMul = (b: XpBoost, name: string, c: Cookable) =>
  b.name === "Giant Truffle" && (c.building === "Smoothie Shack" || c.building === "Deli") ? 1.6 : b.mul;

/** Monday of the week (UTC), as the game's getWeekKey. */
export function weekKey(t: number): string {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10);
}

export interface FactionPet { mul: number; streak: number; week: string; goal?: number; total?: number; reached?: boolean }

/** Faction pet XP boost (getFactionPetBoostMultiplier): from last week's streak, if the pet qualifies. */
export function factionPet(farm: Farm, now: number): FactionPet {
  const f: any = (farm as any).faction;
  const week = weekKey(now);
  const last = weekKey(Date.parse(week) - 7 * 86_400_000);
  const streak = f?.history?.[last]?.collectivePet?.streak ?? 0;
  const cur = f?.history?.[week]?.collectivePet;
  const info = { streak, week, goal: cur?.goalXP, total: cur?.totalXP, reached: cur?.goalReached };
  if (!f || (f.boostCooldownUntil && now < f.boostCooldownUntil) || streak < 2 || !f.pet?.qualifiesForBoost) return { mul: 1, ...info };
  const mul = streak < 4 ? 1.1 : streak < 6 ? 1.2 : streak < 8 ? 1.3 : 1.5;
  return { mul, ...info };
}

export interface ActiveBoosts { list: XpBoost[]; faction: FactionPet; has: (name: string) => boolean }

export function activeBoosts(farm: Farm, now: number, extra: string[] = []): ActiveBoosts {
  const v = new FarmView(farm);
  const vip = ((farm as any).vip?.expiresAt ?? 0) > now;
  const has = (b: XpBoost) =>
    extra.includes(b.name) ||
    (b.kind === "collectible" ? v.has(b.name) : b.kind === "wearable" ? v.wears(b.name) : b.kind === "skill" ? v.skill(b.name) > 0 : b.kind === "vip" ? vip : false);
  const list = xpBoosts((s) => v.skill(s) || 1).filter(has);
  return { list, faction: factionPet(farm, now), has: (n) => list.some((b) => b.name === n) };
}

/** XP of one food with these boosts, as getFoodExpBoost. */
export function boostedXp(name: string, c: Cookable, boosts: XpBoost[], factionMul = 1): number {
  let xp = c.xp;
  for (const b of boosts) {
    if (!b.applies(name, c)) continue;
    xp = xp * boostMul(b, name, c) + (b.plus ?? 0);
  }
  return xp * factionMul;
}

// ---- Cost and ranking -----------------------------------------------------------------------------

/** Cost of one food in FLOWER at market prices; cooked ingredients are costed by their own recipe. */
export function foodCost(name: string, prices: Record<string, number>, seen: Set<string> = new Set()): { cost: number; missing: string[] } {
  const c = COOKABLES[name];
  if (!c || seen.has(name)) return { cost: 0, missing: [name] };
  seen.add(name);
  let cost = 0;
  const missing: string[] = [];
  for (const [i, q] of Object.entries(c.ing)) {
    if (prices[i] !== undefined) cost += prices[i] * q;
    else if (COOKABLES[i]) {
      const sub = foodCost(i, prices, new Set(seen));
      cost += sub.cost * q;
      missing.push(...sub.missing);
    } else missing.push(i);
  }
  return { cost, missing: [...new Set(missing)] };
}

/** Cooking time with the cooking skills (with oil for Swift Sizzle / Turbo Fry / Fry Frenzy). */
export function cookSeconds(c: Cookable, skill: (s: string) => number): number {
  let m = 1;
  if (c.building === "Fire Pit" && skill("Swift Sizzle")) m *= 1 - [0.4, 0.45, 0.5][skill("Swift Sizzle") - 1];
  if (c.building === "Kitchen" && skill("Turbo Fry")) m *= 1 - [0.5, 0.55, 0.6][skill("Turbo Fry") - 1];
  if (c.building === "Deli" && skill("Fry Frenzy")) m *= 1 - [0.6, 0.65, 0.7][skill("Fry Frenzy") - 1];
  if (c.cake && skill("Frosted Cakes")) m *= 1 - [0.1, 0.2, 0.3][skill("Frosted Cakes") - 1];
  if ((c.building === "Fire Pit" || c.building === "Kitchen") && skill("Fast Feasts")) m *= 1 - [0.1, 0.15, 0.2][skill("Fast Feasts") - 1];
  return c.sec * m;
}

export interface Recipe {
  name: string;
  building: string;
  baseXp: number;
  xp: number;
  /** FLOWER per food at market price; undefined when an ingredient has no price. */
  cost?: number;
  missing: string[];
  xpPerFlower?: number;
  /** Cooking seconds for one batch, with the skills. */
  sec: number;
  /** Foods per batch (Double Nom adds food for more ingredients). */
  perBatch: number;
  xpPerHour: number;
  ing: Record<string, number>;
}

export function recipes(farm: Farm, market: Market, now: number, extra: string[] = []): Recipe[] {
  const v = new FarmView(farm);
  const { list, faction } = activeBoosts(farm, now, extra);
  const nom = v.skill("Double Nom");
  const perBatch = 1 + (nom ? [1, 2, 3][nom - 1] : 0);
  return Object.entries(COOKABLES)
    .filter(([name, c]) => c.xp > 1 && !RETIRED.has(name))
    .map(([name, c]) => {
      const xp = boostedXp(name, c, list, faction.mul);
      const { cost, missing } = foodCost(name, market.prices);
      const sec = cookSeconds(c, (s) => v.skill(s));
      const known = missing.length === 0 && cost > 0;
      return {
        name, building: c.building, baseXp: c.xp, xp, missing, sec, perBatch, ing: c.ing,
        cost: known ? cost : undefined,
        xpPerFlower: known ? xp / cost : undefined,
        xpPerHour: (xp * perBatch * 3600) / Math.max(sec, 60),
      };
    });
}

/** Recipes you can buy every ingredient of, best XP per FLOWER first. */
export const byXpPerFlower = (rs: Recipe[]) => rs.filter((r) => r.xpPerFlower).sort((a, b) => b.xpPerFlower! - a.xpPerFlower!);

export interface BuildingPick { building: string; recipe: Recipe; xpPerDay: number; flowerPerDay: number }

/**
 * One recipe per building to cook non-stop: among recipes within `keep` of the best XP per FLOWER,
 * the one that gives the most XP per day (a slow recipe keeps the building idle between visits less).
 */
export function buildingCombo(rs: Recipe[], keep = 0.5): BuildingPick[] {
  const ranked = byXpPerFlower(rs);
  if (!ranked.length) return [];
  const floor = ranked[0].xpPerFlower! * keep;
  const out: BuildingPick[] = [];
  for (const b of [...new Set(ranked.map((r) => r.building))]) {
    const picks = ranked
      .filter((r) => r.building === b)
      .map((r) => {
        const batches = 86_400 / Math.max(r.sec, 60);
        return { building: b, recipe: r, xpPerDay: r.xp * r.perBatch * batches, flowerPerDay: r.cost! * r.perBatch * batches };
      });
    const good = picks.filter((p) => p.recipe.xpPerFlower! >= floor);
    out.push((good.length ? good : picks).sort((a, b) => b.xpPerDay - a.xpPerDay)[0]);
  }
  return out.sort((a, b) => b.xpPerDay - a.xpPerDay);
}

export interface BoostOffer { boost: XpBoost; price?: number; gain: number; owned: boolean }

/**
 * What each missing boost would add on the best recipe, with its floor price.
 * `gain` is the extra XP share on that recipe (0.25 = +25 %).
 */
export function boostOffers(farm: Farm, market: Market, now: number, best?: Recipe): BoostOffer[] {
  const v = new FarmView(farm);
  const act = activeBoosts(farm, now);
  return xpBoosts((s) => v.skill(s) || 1)
    .filter((b) => b.kind !== "vip")
    .map((b) => {
      const owned = act.has(b.name);
      const c = best && COOKABLES[best.name];
      let gain = 0;
      if (c) {
        const base = boostedXp(best!.name, c, act.list);
        const plus = owned ? base : boostedXp(best!.name, c, [...act.list, b].sort(order));
        gain = owned ? 0 : plus / base - 1;
      }
      const price = b.kind === "skill" ? undefined : market.nftFloors[b.name] ?? market.prices[b.name];
      return { boost: b, price, gain, owned };
    });
}

const ORDER = xpBoosts().map((b) => b.name);
const order = (a: XpBoost, b: XpBoost) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name);

/** Days of cooking for the next level with the combo, and its FLOWER cost. */
export function nextLevelPlan(toNext: number, best?: Recipe) {
  if (!best?.xpPerFlower) return undefined;
  const foods = Math.ceil(toNext / best.xp);
  return { foods, flower: toNext / best.xpPerFlower };
}

export interface StockXp {
  /** XP of every cooked food in the inventory, with today's boosts. */
  xp: number;
  foods: number;
  top: { name: string; count: number; xp: number }[];
  /** Level reached after eating it all (ascension only). */
  reach?: Level;
}

/** Everything cooked in the inventory eaten now, every active boost counted (faction pet included). */
export function stockXp(farm: Farm, now: number, extra: string[] = []): StockXp {
  const v = new FarmView(farm);
  const { list, faction } = activeBoosts(farm, now, extra);
  const rows = Object.entries(COOKABLES)
    .map(([name, c]) => {
      const count = Math.floor(v.inventory(name));
      return { name, count, xp: count > 0 ? count * boostedXp(name, c, list, faction.mul) : 0 };
    })
    .filter((r) => r.count > 0 && r.xp > 0)
    .sort((a, b) => b.xp - a.xp);
  const xp = rows.reduce((a, r) => a + r.xp, 0);
  const asc = Number((farm as any).island?.ascensionLevel ?? 0);
  const exp = Number(farm.bumpkin?.experience ?? 0);
  return {
    xp, foods: rows.reduce((a, r) => a + r.count, 0), top: rows.slice(0, 3),
    reach: asc >= 1 ? ascensionLevel(exp + xp, asc) : undefined,
  };
}
