import { describe, expect, it } from "vitest";
import { inferno } from "../src/core/inferno";
import type { Market } from "../src/core/engine";
import type { Farm } from "../src/core/farm";

const market: Market = { flowerUsd: 0.085, date: "2026-12-23", prices: { Wood: 0.013, Obsidian: 14 }, nftFloors: {} };

describe("inferno", () => {
  it("prices the next node from what was already bought", () => {
    const farm = { inventory: { Sunstone: "13", Obsidian: "2" }, farmActivity: { "Crop Plot Bought": 5, "Tree Bought": 5 }, coins: 30_000, trees: {}, crops: {} } as unknown as Farm;
    const x = inferno(farm, {}, market, Date.parse("2026-12-23T21:00:00Z"));
    const plot = x.buys.find((b) => b.name === "Crop Plot")!;
    expect(plot.price).toBe(13);
    expect(plot.affordable).toBe(true);
    expect(x.buys.find((b) => b.name === "Tree")!.price).toBe(19);
    expect(x.buys.find((b) => b.name === "Fruit Patch")!.price).toBe(5);
    expect(x.sunstones).toBe(13);
  });
  it("lists upgrades cheapest first and checks what is missing", () => {
    const trees = Object.fromEntries([...Array(5)].map((_, i) => [`t${i}`, { name: "Tree", multiplier: 1 }]));
    const farm = { inventory: { Obsidian: "3" }, farmActivity: {}, coins: 30_000, trees } as unknown as Farm;
    const x = inferno(farm, {}, market, 0);
    expect(x.upgrades[0].name).toBe("Ancient Tree");
    expect(x.upgrades[0].have).toBe(5);
    expect(x.upgrades[0].ready).toBe(true);
  });
});

import { infernoPlan } from "../src/core/inferno";
describe("inferno plan", () => {
  it("orders Ancient Tree, then the best buy, then Sacred Tree", () => {
    const trees = Object.fromEntries([...Array(5)].map((_, i) => [`t${i}`, { name: "Tree", multiplier: 1 }]).concat([...Array(3)].map((_, i) => [`a${i}`, { name: "Ancient Tree", multiplier: 4, tier: 2 }])));
    const farm = { inventory: { Obsidian: "3.11", Sunstone: "13" }, farmActivity: { "Tree Bought": 5, "Basic Tree Chopped": 0 }, coins: 60_000, trees } as unknown as Farm;
    const x = inferno(farm, { "Basic Tree Chopped": 120, "Ancient Tree Chopped": 66 }, { ...market, prices: { ...market.prices } }, 0);
    const plan = infernoPlan(x);
    expect(plan[0].title).toBe("Upgrade Arbre ancien");
    expect(plan[0].ready).toBe(true);
    expect(plan.at(-1)!.title).toBe("Upgrade Arbre sacré");
  });
});
