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

  it("ranks the add-ons by gain and lists only boosts in stock", () => {
    for (let i = 1; i < g.bonus.length; i++) expect(g.bonus[i].perDay).toBeLessThanOrEqual(g.bonus[i - 1].perDay);
    for (const s of g.stock) expect(s.qty).toBeGreaterThan(0);
  });
});
