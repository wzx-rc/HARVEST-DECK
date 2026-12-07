import { describe, expect, it } from "vitest";
import { dailyGains, priceSeries, type YakaData } from "../src/core/yakamon-data";

const solde = (day: string, value: number, time = "12:00:00") => ({ day, time, values: [{ label: "Solde", value, unit: "FLOWER" }] });
const prix = (day: string, item: string, value: number, time = "08:00:00") => ({ day, time, values: [{ item, label: "Prix", value, unit: "FLOWER" }, { item, label: "Annonces", value: 9, unit: "" }] });

describe("yakamon data", () => {
  it("daily gain is the balance change, summed day after day", () => {
    const d: YakaData = { trading: [solde("2026-12-06", 3700), solde("2026-12-05", 3632.41), solde("2026-12-07", 3650), solde("2026-12-06", 3600, "08:00:00")] };
    const g = dailyGains(d);
    expect(g.map((x) => x.day)).toEqual(["2026-12-05", "2026-12-06", "2026-12-07"]);
    expect(g[0].gain).toBeNull();
    expect(g[1].balance).toBe(3700); // last reading of the day
    expect(g[1].gain).toBeCloseTo(67.59);
    expect(g[2].gain).toBeCloseTo(-50);
    expect(g[2].total).toBeCloseTo(17.59);
  });
  it("uses gains read on the SFL Gain screenshots when there are some", () => {
    const d: YakaData = { trading: [solde("2026-12-05", 100), solde("2026-12-06", 130)], gain: [{ day: "2026-12-06", values: [{ label: "Gain", value: 20 }, { label: "Gain", value: 5 }] }] };
    expect(dailyGains(d)[1].gain).toBe(25);
  });
  it("one price line per resource, last reading of each day", () => {
    const d: YakaData = { trading: [prix("2026-12-06", "Lumber", 0.15), prix("2026-12-05", "Lumber", 0.12), prix("2026-12-05", "Iron Ore", 0.335), prix("2026-12-05", "Lumber", 0.13, "09:00:00")] };
    const s = priceSeries(d);
    expect(s.find((x) => x.item === "Lumber")!.points).toEqual([{ day: "2026-12-05", value: 0.13 }, { day: "2026-12-06", value: 0.15 }]);
    expect(s.find((x) => x.item === "Iron Ore")!.points).toHaveLength(1);
  });
  it("copes with a missing or broken file", () => {
    expect(dailyGains(null)).toEqual([]);
    expect(priceSeries({ trading: [{ day: "x", values: [] }] as never })).toEqual([]);
  });
});

import { balanceWindow, lastDays } from "../src/core/yakamon-data";

describe("yakamon balance window", () => {
  it("counts calendar days across months", () => {
    expect(lastDays("2026-12-02", 3)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
  });
  it("keeps the readings inside the window and the change over it", () => {
    const d: YakaData = { trading: [solde("2026-11-20", 3000), solde("2026-12-05", 3632.41), solde("2026-12-06", 3632.41), solde("2026-12-07", 3669.66)] };
    const w7 = balanceWindow(dailyGains(d), 7, "2026-12-07");
    expect(w7.days).toHaveLength(7);
    expect(w7.points.map((p) => p.day)).toEqual(["2026-12-05", "2026-12-06", "2026-12-07"]);
    expect(w7.change).toBeCloseTo(37.25);
    expect(balanceWindow(dailyGains(d), 30, "2026-12-07").change).toBeCloseTo(669.66);
  });
});
