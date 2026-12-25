import { describe, expect, it } from "vitest";
import { farmRates } from "../src/core/catchup";
import type { Farm } from "../src/core/farm";

const DAY = 86_400_000;
const withDog = { collectibles: { "Farm Dog": [{ coordinates: { x: 0, y: 0 } }] }, inventory: { "Farm Dog": "1" } } as unknown as Farm;

describe("farmRates", () => {
  const snaps = [
    { at: 0, own: [], farmActivity: { "Sheep Fed": 0 } },
    { at: 10 * DAY, own: ["Farm Dog"], farmActivity: { "Sheep Fed": 100 } },
    { at: 20 * DAY, own: ["Farm Dog"], farmActivity: { "Sheep Fed": 100 + 100 / 0.75 } },
  ];
  it("counts a new speed boost as if owned the whole window", () => {
    const r = farmRates(snaps, withDog);
    expect(r.boosted["Farm Dog"]).toBeCloseTo(0.5);
    expect(r.rates["Sheep Fed"]).toBeCloseTo(10 / 0.75);
  });
  it("leaves the rates alone without the farm or the boost", () => {
    expect(farmRates(snaps).rates["Sheep Fed"]).toBeCloseTo((100 + 100 / 0.75) / 20);
    expect(farmRates(snaps, { inventory: {} } as unknown as Farm).rates["Sheep Fed"]).toBeCloseTo((100 + 100 / 0.75) / 20);
  });
});
