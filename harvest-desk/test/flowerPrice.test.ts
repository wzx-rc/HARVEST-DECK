import { describe, expect, it } from "vitest";
import { rateWindow } from "../src/core/flowerPrice";

const H = 3_600_000, D = 24 * H, now = Date.UTC(2026, 11, 12, 12);
describe("flower price window", () => {
  const pts = [
    { at: now - 40 * D, usd: 0.10 }, { at: now - 6 * D, usd: 0.14 }, { at: now - 6 * D + 60_000, usd: 0.15 },
    { at: now - 2 * D, usd: 0.12 }, { at: now - H, usd: 0.13 }, { at: now - 3 * D, usd: 0 },
  ];
  it("keeps the period, one point per hour, and the change", () => {
    const w = rateWindow(pts, 7, now);
    expect(w.points.map((p) => p.usd)).toEqual([0.15, 0.12, 0.13]);
    expect(w.change).toBeCloseTo((0.13 / 0.15 - 1) * 100);
    expect(w.min!.usd).toBe(0.12);
    expect(w.max!.usd).toBe(0.15);
  });
  it("takes everything with Infinity", () => {
    expect(rateWindow(pts, Infinity, now).points).toHaveLength(4);
  });
  it("copes with no data", () => {
    expect(rateWindow([], 7, now).change).toBeNull();
  });
});
