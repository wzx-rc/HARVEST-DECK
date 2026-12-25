import { Engine, type Market, type Rates } from "./engine";
import { type Farm, FarmView } from "./farm";

/** One NFT of the goal: the target is the best buy offer (else the floor); the floor is shown for reference. */
export interface GoalItem { name: string; price: number; floor: number; offer: boolean; owned: boolean }

/** Gain per day (FLOWER) once the combo is bought, for a number of rice harvests per pot and per day. */
export interface GoalStep { harvests: number; perDay: number; label: string }

export interface RiceGoal {
  items: GoalItem[];
  /** FLOWER still to pay (items not owned). */
  total: number;
  /** FLOWER on the farm today (farm.balance): the NFT budget. */
  balance: number;
  /** Rice harvests per pot and per day today, and with Turbo Sprout when harvested as soon as ready. */
  now: number;
  max: number;
  steps: GoalStep[];
  /** Gain per day when harvested as soon as ready. */
  full: number;
  /** Next NFTs worth adding on top of the combo (harvested as soon as ready), best first. */
  bonus: { name: string; price: number; perDay: number; wearable: boolean }[];
  /** Rice Rocket ranks to take once the combo is there (null when maxed). */
  rocket: { from: number; points: number; shards: number; perDay: number; alone: number } | null;
  /** Greenhouse fertilisers: stock, cheapest recipe and what one brings on a rice pot (FLOWER). */
  stock: Fertiliser[];
  /** Spice Rack treats for animals (Salt Lick, Honey Treat), on the animal where they pay most. */
  treats: Treat[];
}

export interface Fertiliser {
  name: string; qty: number; effect: string;
  /** Cheapest recipe at market prices: pickled crop + 5 Salt, then 1 Refined Salt (10 Salt). */
  recipe: string; cost: number;
  /** Gain of one, on one rice harvest. Greenhouse Glow only when replanted as soon as ready. */
  gain: number;
}

export interface Treat {
  name: string; qty: number; effect: string; recipe: string;
  /** FLOWER to make one. */
  cost: number;
  /** FLOWER one brings on the best animal, over the harvests it lasts. */
  gain: number;
  /** Animal it is best on (French), or why it does nothing. */
  on: string;
  harvests: number;
}

const ANIMAL_FR: Record<string, string> = { Sheep: "un mouton", Cow: "une vache", Chicken: "une poule", Pig: "un cochon" };

/**
 * Spice Rack treats (spiceRack.ts, applyAnimalFeedBuff.ts): one per animal, lasts 3 harvests (6 with
 * Vibraphone). Salt Lick: produce ×1.05 (animals.ts). Honey Treat: feed ×0.75, nothing on an animal fed free.
 * Each takes 1 Refined Salt (10 Salt); Honey Treat also 1 Honey.
 */
export function animalTreats(farm: Farm, rates: Rates, market: Market): Treat[] {
  const view = new FarmView(farm);
  const eng = new Engine(farm, rates, market);
  const harvests = view.has("Vibraphone") ? 6 : 3;
  const salt = (market.prices["Salt"] ?? 0) * 10, honey = market.prices["Honey"] ?? 0;
  const heads = ["Sheep", "Cow", "Chicken", "Pig"].map((t) => ({ t, h: eng.animalPerHead(t) })).filter((x) => x.h) as { t: string; h: NonNullable<ReturnType<Engine["animalPerHead"]>> }[];
  const best = (f: (h: (typeof heads)[number]["h"]) => number) => heads.map((x) => ({ t: x.t, v: f(x.h) })).sort((a, b) => b.v - a.v)[0];
  const lick = best((h) => 0.05 * h.value * harvests);
  const treat = best((h) => 0.25 * h.feed * harvests);
  const qty = (n: string) => Math.floor(Number(farm.inventory?.[n] ?? 0));
  return [
    { name: "Salt Lick", qty: qty("Salt Lick"), effect: `+5 % de produits pendant ${harvests} récoltes`, recipe: "1 Refined Salt (10 Salt)", cost: salt, gain: lick?.v ?? 0, on: lick ? `sur ${ANIMAL_FR[lick.t]}` : "pas d'animaux", harvests },
    { name: "Honey Treat", qty: qty("Honey Treat"), effect: `−25 % de nourriture pendant ${harvests} récoltes`, recipe: "1 Refined Salt (10 Salt) + 1 Honey", cost: salt + honey, gain: treat && treat.v > 0 ? treat.v : 0, on: treat && treat.v > 0 ? `sur ${ANIMAL_FR[treat.t]}` : "tous tes animaux sont nourris gratuitement", harvests },
  ];
}

const ROCKET = [1, 0.9, 0.85, 0.8];
/** Startable fermentation recipes (GREENHOUSE_FERMENTATION_STARTABLE_IDS, spiceRack.ts): crops per pickled jar. */
const FERTILISERS: Record<string, { effect: string; crops: Record<string, number> }> = {
  "Greenhouse Goodie": { effect: "+0,2 riz sur une récolte", crops: { Radish: 10, Onion: 10, Pepper: 30 } },
  "Greenhouse Glow": { effect: "pousse 1,25× plus vite sur une récolte", crops: { Tomato: 15, Zucchini: 75, Broccoli: 20 } },
};
/** 5 Salt to pickle, 10 Salt for the Refined Salt. */
const SALT_PER_FERTILISER = 15;

const POTS_DEFAULT = 4;

/**
 * Wzx's goal (19/12): Turbo Sprout + Pharaoh Gnome with the greenhouse full of rice.
 * Turbo Sprout halves greenhouse growth, so it doubles the harvests only if they are picked
 * as often; Pharaoh Gnome adds +2 per harvest. Gain = greenhouse net with the Gnome, scaled
 * to the harvests per pot, minus today's greenhouse net, capped at twice today's pace.
 */
export function riceGoal(farm: Farm, rates: Rates, market: Market): RiceGoal {
  const view = new FarmView(farm);
  const gh = (collectibles: string[]) => new Engine(farm, rates, market, { collectibles }).report().categories.greenhouse.net;
  const items: GoalItem[] = ["Turbo Sprout", "Pharaoh Gnome"].map((name) => {
    const floor = market.nftFloors[name] ?? 0, offer = market.nftOffers?.[name];
    return { name, price: offer ?? floor, floor, offer: offer !== undefined, owned: view.has(name) };
  });
  const pots = Object.keys((farm as { greenhouse?: { pots?: object } }).greenhouse?.pots ?? {}).length || POTS_DEFAULT;
  const now = (rates["Rice Harvested"] ?? 0) / pots;
  const max = now * 2;
  const base = gh([]), gnome = gh(["Pharaoh Gnome"]);
  const full = 2 * gnome - base;
  const at = (n: number) => (now > 0 ? Math.min(full, (gnome * n) / now - base) : full);
  const steps: GoalStep[] = [2, 3, 4].filter((n) => n < max).map((n) => ({ harvests: n, perDay: at(n), label: `${n} récoltes par jour` }));
  steps.push({ harvests: max, perDay: full, label: "dès que c'est prêt" });
  // An add-on X: whole-farm gain with the Gnome, the greenhouse part counted twice for Turbo Sprout.
  const report = (extra: { collectibles?: string[]; wearables?: string[] }) => new Engine(farm, rates, market, extra).report();
  const withGnome = report({ collectibles: ["Pharaoh Gnome"] });
  const bonus = ([["Kuebiko", false], ["Hoot", false], ["Oil Can", true]] as const)
    .filter(([n, w]) => !(w ? view.wears(n) : view.has(n)) && market.nftFloors[n])
    .map(([name, wearable]) => {
      const r = report(wearable ? { collectibles: ["Pharaoh Gnome"], wearables: [name] } : { collectibles: ["Pharaoh Gnome", name] });
      const perDay = (r.net - withGnome.net) + (r.categories.greenhouse.net - withGnome.categories.greenhouse.net);
      return { name, price: market.nftFloors[name], perDay, wearable };
    })
    .filter((b) => b.perDay > 1e-6)
    .sort((a, b) => b.perDay - a.perDay);
  const rank = Math.min(view.skill("Rice Rocket"), 3);
  const riceNet = withGnome.categories.greenhouse.lines.find((l) => l.key === "Rice")?.net ?? 0;
  const riceToday = report({}).categories.greenhouse.lines.find((l) => l.key === "Rice")?.net ?? 0;
  const speed = ROCKET[rank] / ROCKET[3] - 1;
  // perDay: with the combo (Turbo doubles the harvests); alone: today, without Turbo Sprout nor Gnome.
  // A tier 2 rank-up costs 3 points and 2 shards (bumpkinSkills.ts getSkillUpgradeCost).
  const rocket = rank < 3 ? { from: rank, points: (3 - rank) * 3, shards: (3 - rank) * 2, perDay: 2 * riceNet * speed, alone: riceToday * speed } : null;
  // One fertiliser per rice harvest: Goodie adds 0.2 Rice; Glow cuts the grow by a fifth, so a fifth more harvests.
  const rice = market.prices["Rice"] ?? 0;
  const perHarvest = (rates["Rice Harvested"] ?? 0) > 0 ? (base > 0 ? (new Engine(farm, rates, market).report().categories.greenhouse.lines.find((l) => l.key === "Rice")?.net ?? 0) / rates["Rice Harvested"] : 0) : 0;
  const salt = (market.prices["Salt"] ?? 0) * SALT_PER_FERTILISER;
  const stock: Fertiliser[] = Object.entries(FERTILISERS).map(([name, f]) => {
    const [crop, qty] = Object.entries(f.crops).filter(([c]) => market.prices[c]).sort((a, b) => a[1] * market.prices[a[0]] - b[1] * market.prices[b[0]])[0] ?? ["", 0];
    return {
      name, effect: f.effect, qty: Math.floor(Number(farm.inventory?.[name] ?? 0)),
      recipe: crop ? `${qty} ${crop} + ${SALT_PER_FERTILISER} Salt` : "",
      cost: crop ? qty * market.prices[crop] + salt : 0,
      gain: name === "Greenhouse Goodie" ? 0.2 * rice : 0.2 * perHarvest,
    };
  });
  return {
    items, total: items.filter((i) => !i.owned).reduce((a, i) => a + i.price, 0),
    balance: Number(farm.balance ?? 0), now, max, steps, full, bonus, rocket, stock, treats: animalTreats(farm, rates, market),
  };
}
