import { Engine, type Market, type Rates } from "./engine";
import { type Farm, FarmView } from "./farm";

/** One NFT of the goal, with its floor price in FLOWER. */
export interface GoalItem { name: string; price: number; owned: boolean }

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
  rocket: { from: number; points: number; perDay: number } | null;
  /** Greenhouse boosts already in the inventory, free to use. */
  stock: { name: string; qty: number; effect: string }[];
}

const ROCKET = [1, 0.9, 0.85, 0.8];
const STOCK: Record<string, string> = { "Greenhouse Goodie": "+0,2 riz sur un pot", "Greenhouse Glow": "pousse 1,25× plus vite" };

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
  const items: GoalItem[] = ["Turbo Sprout", "Pharaoh Gnome"].map((name) => ({ name, price: market.nftFloors[name] ?? 0, owned: view.has(name) }));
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
  const rocket = rank < 3 ? { from: rank, points: (3 - rank) * 2, perDay: 2 * riceNet * (ROCKET[rank] / ROCKET[3] - 1) } : null;
  const stock = Object.entries(STOCK).map(([name, effect]) => ({ name, effect, qty: Math.floor(Number(farm.inventory?.[name] ?? 0)) })).filter((s) => s.qty > 0);
  return {
    items, total: items.filter((i) => !i.owned).reduce((a, i) => a + i.price, 0),
    balance: Number(farm.balance ?? 0), now, max, steps, full, bonus, rocket, stock,
  };
}
