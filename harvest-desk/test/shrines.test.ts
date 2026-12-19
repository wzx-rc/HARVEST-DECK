import { describe, expect, it } from "vitest";
import fixture from "../src/demo/fixture.json";
import { Engine, dailyRates, type Market } from "../src/core/engine";
import type { Farm } from "../src/core/farm";
import { SHRINE_WEEK, shrineRuns } from "../src/core/shrines";

const market = fixture.market as Market;
const { rates } = dailyRates(fixture.snapshots);
const base = fixture.farm as unknown as Farm;
const DAY = 86_400_000;

describe("shrineRuns", () => {
  const start = Date.parse("2026-11-13T04:51:00Z");
  const farm: Farm = structuredClone(base);
  farm.collectibles = { ...farm.collectibles, "Collie Shrine": [{ coordinates: { x: 1, y: 1 }, createdAt: start, extendedMs: 2 * SHRINE_WEEK } as never], "Boar Shrine": [{ createdAt: start, removedAt: start + DAY } as never] };
  const report = new Engine(farm, rates, market).report();
  const now = start + 10 * DAY;
  const r = shrineRuns(farm, report, market, now).find((x) => x.name === "Collie Shrine")!;

  it("counts each week paid with its recipe, and only placed shrines it can price", () => {
    expect(shrineRuns(farm, report, market, now).map((x) => x.name)).not.toContain("Boar Shrine");
    expect(r.weeks).toBe(3);
    expect(r.days).toBe(21);
    expect(r.elapsed).toBe(10);
    const recipe = 15 * (market.prices.Acorn ?? 0) + 10 * (market.prices["Frost Pebble"] ?? 0) + 10 * (market.prices["Chewed Bone"] ?? 0);
    expect(r.cost).toBeCloseTo(3 * recipe);
  });

  it("credits the shrine with the part of the sheep and cow income its 1.35× speed brings", () => {
    const sheep = report.categories.animals.lines.find((l) => l.key === "Sheep")!.net;
    expect(r.parts.find((p) => p.label === "Moutons")!.perDay).toBeCloseTo(sheep * (1 - 1 / 1.35));
    expect(r.netTotal).toBeCloseTo(r.perDay * 21 - r.cost);
    expect(r.active).toBe(true);
  });
});

describe("shrineIdeas", () => {
  it("prices the shrines not running for one week, speed gains on top of measured activity", async () => {
    const { shrineIdeas } = await import("../src/core/shrines");
    const farm: Farm = structuredClone(base);
    const report = new Engine(farm, rates, market).report();
    const ideas = shrineIdeas(farm, report, market, Date.parse("2026-12-19T12:00:00Z"), rates);
    const toucan = ideas.find((i) => i.name === "Toucan Shrine")!;
    const fruits = report.categories.fruits.net;
    expect(toucan.perDay).toBeCloseTo(fruits * 0.35);
    expect(toucan.netWeek).toBeCloseTo(toucan.perDay * 7 - toucan.recipeCost);
    const legendary = ideas.find((i) => i.name === "Legendary Shrine")!;
    const wheat = (rates["Wheat Planted"] ?? 0) * (market.prices.Wheat ?? 0);
    if (wheat > 0) expect(legendary.parts.find((p) => p.label.startsWith("Cultures"))!.perDay).toBeGreaterThanOrEqual(wheat - 1e-9);
    expect(ideas.map((i) => i.netWeek)).toEqual([...ideas.map((i) => i.netWeek)].sort((a, b) => b - a));
  });
});

describe("shrine durations", () => {
  it("charges the Legendary Shrine's recipe every day: it lasts 24 h", async () => {
    const { shrineIdeas, shrineDuration } = await import("../src/core/shrines");
    expect(shrineDuration("Legendary Shrine")).toBe(DAY);
    expect(shrineDuration("Sparrow Shrine")).toBe(7 * DAY);
    const report = new Engine(base, rates, market).report();
    const l = shrineIdeas(base, report, market, Date.parse("2026-12-19T12:00:00Z"), rates).find((i) => i.name === "Legendary Shrine")!;
    expect(l.perWeek).toBe(7);
    expect(l.netWeek).toBeCloseTo(l.perDay * 7 - 7 * l.recipeCost);
  });
});
