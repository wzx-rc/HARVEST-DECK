import { describe, expect, it } from "vitest";
import fixture from "../src/demo/fixture.json";
import { dailyRates, type Market } from "../src/core/engine";
import type { Farm } from "../src/core/farm";
import { without } from "../src/core/marketplace";
import { riceGoal } from "../src/core/combo";

const market = fixture.market as Market;
const { rates } = dailyRates(fixture.snapshots);
const farm = without(fixture.farm as unknown as Farm, "Turbo Sprout");

describe("riceGoal", () => {
  const g = riceGoal(farm, rates, market);

  it("prices Turbo Sprout then Pharaoh Gnome at their floor", () => {
    expect(g.items.map((i) => i.name)).toEqual(["Turbo Sprout", "Pharaoh Gnome"]);
    expect(g.total).toBeCloseTo((market.nftFloors["Turbo Sprout"] ?? 0) + (market.nftFloors["Pharaoh Gnome"] ?? 0));
  });

  it("gains grow with the harvests per day and stop at twice today's pace", () => {
    const gains = g.steps.map((s) => s.perDay);
    for (let i = 1; i < gains.length; i++) expect(gains[i]).toBeGreaterThanOrEqual(gains[i - 1]);
    expect(g.steps[g.steps.length - 1].harvests).toBeCloseTo(g.now * 2);
    expect(g.full).toBeGreaterThan(0);
  });

  it("ranks the add-ons by gain and lists both greenhouse fertilisers", () => {
    for (let i = 1; i < g.bonus.length; i++) expect(g.bonus[i].perDay).toBeLessThanOrEqual(g.bonus[i - 1].perDay);
    expect(g.stock.map((f) => f.name)).toEqual(["Greenhouse Goodie", "Greenhouse Glow"]);
  });
});

describe("greenhouse fertilisers", () => {
  const g = riceGoal(farm, rates, market);
  it("prices the cheapest recipe with 15 Salt and values Goodie at 0.2 Rice", () => {
    const goodie = g.stock.find((f) => f.name === "Greenhouse Goodie")!;
    const salt = 15 * (market.prices.Salt ?? 0);
    const cheapest = Math.min(...([["Radish", 10], ["Onion", 10], ["Pepper", 30]] as const).filter(([c]) => market.prices[c]).map(([c, q]) => q * market.prices[c]));
    expect(goodie.cost).toBeCloseTo(cheapest + salt);
    expect(goodie.gain).toBeCloseTo(0.2 * (market.prices.Rice ?? 0));
  });
});
