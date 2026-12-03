import { describe, expect, it } from "vitest";
import fixture from "../src/demo/fixture.json";
import { boardSummary, bonusWeek, weekKey } from "../src/core/bounties";
import { Engine, type Market } from "../src/core/engine";
import type { Farm } from "../src/core/farm";
import { COINS_PER_FLOWER } from "../src/core/gameData";
import { ticketPlan } from "../src/core/tickets";

const farm = fixture.farm as unknown as Farm;
const market = fixture.market as Market;
const now = Date.parse("2026-11-11T22:00:00Z");
const reqs = farm.bounties!.requests!;

describe("boardSummary", () => {
  const b = boardSummary(farm, market, now)!;
  it("adds the Duende set's +3 to every bounty that pays tickets", () => {
    const base = reqs.filter((r) => !(r.name in { Chicken: 1, Cow: 1, Sheep: 1, Pig: 1 })).reduce((a, r) => a + (r.items?.["Duende Cap"] ?? 0), 0);
    const paying = reqs.filter((r) => !(r.name in { Chicken: 1, Cow: 1, Sheep: 1, Pig: 1 }) && r.items?.["Duende Cap"]).length;
    expect(b.mega.tickets).toBe(base + 3 * paying);
  });
  it("prices Obsidian at what a Lava Pit costs, animals at a new one", () => {
    expect(b.obsidian.count).toBe(3);
    expect(b.obsidian.cost).toBeCloseTo(3 * new Engine(farm, {}, market).obsidianCost(), 6);
    const chickens = b.lines.find((l) => l.name === "Chicken")!;
    expect(chickens.cost).toBeCloseTo((chickens.count * 50) / COINS_PER_FLOWER, 6);
    expect(b.animals.back).toBeGreaterThan(b.animals.cost);
  });
  it("prices a doll at its Crafting Box recipe, a Doll inside", () => {
    const moo = b.lines.find((l) => l.name === "Moo Doll")!;
    const p = market.prices;
    expect(moo.unknown).toBe(false);
    expect(moo.cost).toBeCloseTo(8 * p.Leather + 4 * p.Leather + 5 * p.Wool, 6);
  });
  it("gives the bonus except on the auction and rest weeks", () => {
    expect(b.bonus).toBe(100);
    expect(weekKey(Date.parse("2027-01-06T12:00:00Z"))).toBe("2027-01-04");
    expect(bonusWeek(Date.parse("2027-01-06T12:00:00Z"))).toBe(false);
    expect(bonusWeek(Date.parse("2026-12-03T12:00:00Z"))).toBe(true);
  });
});

describe("ticket goal options", () => {
  const all = ticketPlan(farm, now)!, opt = ticketPlan(farm, now, undefined, { skipObsidian: true, choresDone: 0.7 })!;
  const src = (p: typeof all, id: string) => p.sources.find((s) => s.id === id)!.total;
  it("leaves out the Obsidian bounties and every bonus", () => {
    const b = boardSummary(farm, market, now)!;
    const weeks = 11; // new boards before the chapter ends
    // This week's Obsidian and bonus are already taken in the fixture; the auction week (4 Jan) has no bonus.
    expect(src(all, "bounties") - src(opt, "bounties")).toBe(weeks * b.obsidian.tickets + (weeks - 1) * 100);
  });
  it("counts 70 % of the chores", () => {
    expect(src(opt, "chores")).toBeLessThan(src(all, "chores") * 0.75);
    expect(src(opt, "chores")).toBeGreaterThan(src(all, "chores") * 0.6);
  });
});
