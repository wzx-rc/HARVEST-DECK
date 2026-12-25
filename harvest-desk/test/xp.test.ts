import { describe, expect, it } from "vitest";
import { COOKABLES, ascensionBaseline, ascensionLevel, bandXp, boostedXp, buildingCombo, byXpPerFlower, factionPet, foodCost, levelXp, recipes, weekKey, xpBoosts } from "../src/core/xp";
import type { Market } from "../src/core/engine";
import type { Farm } from "../src/core/farm";

const market: Market = { flowerUsd: 0.09, date: "2026-12-23", prices: { Milk: 0.06, Honey: 0.12, Wheat: 0.016, Egg: 0.03, Cabbage: 0.0016, Carrot: 0.0015 }, nftFloors: { Observatory: 190 } };
const now = Date.parse("2026-12-23T18:00:00Z");

describe("levels", () => {
  it("matches the game's ascension bands", () => {
    expect(bandXp(1)).toBe(50_000_000);
    expect(bandXp(3)).toBe(105_000_000);
    expect(ascensionBaseline(3)).toBe(94_333_905 + 50_000_000 + 75_000_000);
  });
  it("places Wzx's 229 M XP at ascension 3, level 8", () => {
    const l = ascensionLevel(229_067_225, 3);
    expect(l.level).toBe(8);
    expect(l.span).toBeCloseTo(levelXp(3, 8));
    expect(l.progress + l.toNext).toBeCloseTo(l.span);
  });
});

describe("food XP", () => {
  it("applies boosts like getFoodExpBoost", () => {
    const b = xpBoosts().filter((x) => ["Blossombeard", "Drive-Through Deli", "VIP"].includes(x.name));
    expect(boostedXp("Cheese", COOKABLES["Cheese"], b)).toBeCloseTo(1 * 1.1 * 1.1 * 1.15);
    expect(boostedXp("Honey Cake", COOKABLES["Honey Cake"], b)).toBeCloseTo(4000 * 1.1 * 1.1);
    const cake = xpBoosts().filter((x) => x.name === "Grain Grinder");
    expect(boostedXp("Honey Cake", COOKABLES["Honey Cake"], cake)).toBeCloseTo(4800);
  });
  it("costs cooked ingredients by their own recipe", () => {
    const c = foodCost("Lemon Cheesecake", { ...market.prices, Lemon: 0.01 });
    expect(c.missing).toEqual([]);
    expect(c.cost).toBeGreaterThan(3 * 0.06);
    expect(foodCost("Mushroom Soup", market.prices).missing).toContain("Wild Mushroom");
  });
  it("reads the faction pet boost from last week's streak", () => {
    expect(weekKey(now)).toBe("2026-12-21");
    const farm = { faction: { pet: { qualifiesForBoost: true }, history: { "2026-12-14": { collectivePet: { streak: 4 } } } } } as unknown as Farm;
    expect(factionPet(farm, now).mul).toBe(1.2);
    expect(factionPet({} as Farm, now).mul).toBe(1);
  });
  it("ranks recipes and picks one per building", () => {
    const farm = { bumpkin: { skills: { "Double Nom": 1 } }, inventory: {} } as unknown as Farm;
    const rs = recipes(farm, market, now);
    const ranked = byXpPerFlower(rs);
    expect(ranked.length).toBeGreaterThan(3);
    expect(ranked[0].xpPerFlower).toBeGreaterThanOrEqual(ranked[1].xpPerFlower!);
    expect(rs.find((r) => r.name === "Cheese")).toBeUndefined();
    expect(ranked[0].perBatch).toBe(2);
    const combo = buildingCombo(rs);
    expect(new Set(combo.map((p) => p.building)).size).toBe(combo.length);
  });
});

import { stockXp } from "../src/core/xp";
describe("stock XP", () => {
  it("adds the boosted XP of cooked food and the level it reaches", () => {
    const farm = { inventory: { "Mashed Potato": "10" }, bumpkin: { experience: 0, equipped: {}, skills: {} }, collectibles: {}, home: { collectibles: {} }, island: { ascensionLevel: 1 } } as unknown as Farm;
    const s = stockXp(farm, Date.parse("2026-12-25T00:00:00Z"));
    expect(s.foods).toBe(10);
    expect(s.xp).toBeCloseTo(30, 5);
    expect(s.reach!.level).toBeGreaterThanOrEqual(1);
  });
});
