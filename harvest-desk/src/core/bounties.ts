import chapters from "./data/chapters.json";
import { currentChapter } from "./deliveries";
import { Engine, type Market } from "./engine";
import { FarmView, type Farm } from "./farm";
import { COINS_PER_FLOWER, DOLL_RECIPES } from "./gameData";
import { gemCost } from "./gems";
import { Valuer } from "./valuation";

/**
 * The weekly bounty board, priced. Rules from the game code:
 * - sellBounty.ts → generateBountyTicket: each bounty paying tickets gives +1 per chapter boost item
 *   (the Duende set), generateBountyCoins: animal coins ×(1 + Bountiful Bounties).
 * - sellAnimal.ts: an animal bounty takes the animal away; it is priced at a new one (animals.ts).
 * - Dolls: their Crafting Box recipe (DOLL_RECIPES).
 * - claimBountyBonus.ts: the weekly bonus needs every non-animal bounty done (the "Mega Bounty Board"),
 *   and is not given on the weeks in NO_BONUS_BOUNTIES_WEEK.
 */

const TICKET_NAME = chapters.ticketName as Record<string, string>;
const BOOSTS = chapters.boosts as Record<string, string[]>;
const NO_BONUS = new Set(chapters.noBonusWeeks as string[]);
export const BOUNTY_BONUS = chapters.bountyBonus as number;

/** Coins for a new animal (animals.ts → ANIMALS). */
export const ANIMAL_COINS: Record<string, number> = { Chicken: 50, Cow: 100, Sheep: 120, Pig: 100 };
/** Giant fruits from Magic Beans: what the shop pays for them (beans.ts → sellPrice). */
const GIANT_FRUIT_COINS: Record<string, number> = { "Giant Orange": 800, "Giant Apple": 2000, "Giant Banana": 5000 };
const BOUNTIFUL = [0.5, 0.75, 1];

export const isAnimal = (name: string) => name in ANIMAL_COINS;
export const isObsidian = (name: string) => name === "Obsidian";

/** Monday 00:00 UTC of the week holding `t`, as "YYYY-MM-DD" (getWeekKey). */
export const weekKey = (t: number) => {
  const day = Math.floor(t / 86_400_000) * 86_400_000;
  return new Date(day - ((new Date(day).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};
export const bonusWeek = (t: number) => !NO_BONUS.has(weekKey(t));

/** Tickets one bounty pays: its base, plus one per chapter boost item you have or wear. */
export function bountyTickets(farm: Farm, base: number, chapter: string | undefined): number {
  if (!base) return 0;
  const f = new FarmView(farm);
  return base + (chapter ? BOOSTS[chapter] ?? [] : []).filter((i) => f.has(i) || f.wears(i)).length;
}

export interface BountyLine {
  name: string;
  animal: boolean;
  count: number;
  /** FLOWER: what you give. */
  cost: number;
  tickets: number;
  /** FLOWER: coins (at the bank rate) and gems (at what you pay for them) it gives back. */
  back: number;
  coins: number;
  gems: number;
  estimated: boolean;
  /** No price known: counted 0. */
  unknown: boolean;
}

export interface BoardGroup { cost: number; tickets: number; back: number; coins: number; gems: number }

export interface BoardSummary {
  ticket: string;
  lines: BountyLine[];
  mega: BoardGroup;
  animals: BoardGroup;
  /** Part of the Mega board that is Obsidian. */
  obsidian: BoardGroup & { count: number };
  /** FLOWER for one Obsidian: a Lava Pit's ingredients over its yield. */
  obsidianCost: number;
  /** Bonus tickets this week (0 on the weeks without bonus). */
  bonus: number;
  unknown: string[];
}

const group = (lines: BountyLine[]): BoardGroup => lines.reduce(
  (a, l) => ({ cost: a.cost + l.cost, tickets: a.tickets + l.tickets, back: a.back + l.back, coins: a.coins + l.coins, gems: a.gems + l.gems }),
  { cost: 0, tickets: 0, back: 0, coins: 0, gems: 0 },
);

/** This week's board: what each bounty costs and gives, grouped by item. */
export function boardSummary(farm: Farm, market: Market, now: number): BoardSummary | null {
  const reqs = farm.bounties?.requests ?? [];
  if (!reqs.length) return null;
  const chapter = currentChapter(now)?.name;
  const ticket = (chapter && TICKET_NAME[chapter]) || "";
  const engine = new Engine(farm, {}, market);
  const obsidianCost = engine.obsidianCost();
  const known: Record<string, number> = { Oil: engine.oilPrice(), Obsidian: obsidianCost };
  // Dolls: their Crafting Box recipe, the plain Doll first since the others hold one.
  const dolls = new Valuer(market, known);
  known.Doll = dolls.basket(DOLL_RECIPES.Doll).flower;
  for (const [name, items] of Object.entries(DOLL_RECIPES)) if (name !== "Doll") known[name] = new Valuer(market, known).basket(items).flower;
  const valuer = new Valuer(market, known);
  const f = new FarmView(farm);
  const bountiful = f.skill("Bountiful Bounties");
  const coinBoost = 1 + (bountiful ? BOUNTIFUL[Math.min(bountiful, 3) - 1] : 0);

  const by = new Map<string, BountyLine>();
  for (const r of reqs) {
    const animal = isAnimal(r.name);
    let cost: number, estimated = false, unknown = false;
    if (animal) cost = ANIMAL_COINS[r.name] / COINS_PER_FLOWER;
    else if (GIANT_FRUIT_COINS[r.name]) cost = GIANT_FRUIT_COINS[r.name] / COINS_PER_FLOWER;
    else if (isObsidian(r.name)) cost = obsidianCost;
    else { const v = valuer.item(r.name); cost = v.flower; estimated = v.estimated; unknown = v.unknown.length > 0; }
    const coins = ((r.coins ?? 0) * (animal ? coinBoost : 1)) / COINS_PER_FLOWER;
    const gems = r.items?.Gem ? gemCost(r.items.Gem, market.flowerUsd).flower : 0;
    const tickets = bountyTickets(farm, r.items?.[ticket] ?? 0, chapter);
    const l = by.get(r.name) ?? { name: r.name, animal, count: 0, cost: 0, tickets: 0, back: 0, coins: 0, gems: 0, estimated: false, unknown: false };
    l.count++; l.cost += cost; l.tickets += tickets; l.coins += coins; l.gems += gems; l.back += coins + gems;
    l.estimated ||= estimated; l.unknown ||= unknown;
    by.set(r.name, l);
  }
  const lines = [...by.values()].sort((a, b) => Number(a.animal) - Number(b.animal) || b.tickets - a.tickets);
  const obs = lines.filter((l) => isObsidian(l.name));
  return {
    ticket, lines, obsidianCost,
    mega: group(lines.filter((l) => !l.animal)),
    animals: group(lines.filter((l) => l.animal)),
    obsidian: { ...group(obs), count: obs.reduce((a, l) => a + l.count, 0) },
    bonus: bonusWeek(now) ? BOUNTY_BONUS : 0,
    unknown: lines.filter((l) => l.unknown).map((l) => l.name),
  };
}
