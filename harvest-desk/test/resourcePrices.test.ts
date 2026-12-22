import { describe, expect, it } from "vitest";
import { TRACKED, priceSeries, trackedPrices } from "../src/core/resourcePrices";
import type { Market } from "../src/core/engine";

describe("resource prices", () => {
  it("keeps the 13 resources Wzx sells, Milk and Honey last", () => {
    expect(TRACKED.map((r) => r.name)).toEqual(["Wheat", "Yam", "Rice", "Wood", "Stone", "Iron", "Gold", "Crimstone", "Obsidian", "Wool", "Merino Wool", "Milk", "Honey"]);
    const m = { prices: { Wheat: 0.02, Apple: 1 } } as unknown as Market;
    expect(trackedPrices(m)).toEqual({ Wheat: 0.02 });
  });
  it("gives the change over the period", () => {
    const DAY = 86_400_000, now = 40 * DAY;
    const pts = [{ at: 0, prices: { Wheat: 1 } }, { at: 35 * DAY, prices: { Wheat: 2 } }, { at: now, prices: { Wheat: 3 } }];
    expect(priceSeries(pts, "Wheat", 7, now).change).toBeCloseTo(0.5);
    expect(priceSeries(pts, "Wheat", Infinity, now).change).toBeCloseTo(2);
  });
});
