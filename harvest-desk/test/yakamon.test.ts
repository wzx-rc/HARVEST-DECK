import { describe, expect, it } from "vitest";
import { dayKey, fileNameFor, groupByDay, safeId, type YakaShot } from "../src/core/yakamon";

describe("yakamon", () => {
  it("files by local day", () => {
    expect(dayKey(new Date(2026, 11, 5, 23, 59).getTime())).toBe("2026-12-05");
    expect(dayKey(new Date(2026, 11, 6, 0, 1).getTime())).toBe("2026-12-06");
  });
  it("names files by hour with a safe name", () => {
    expect(fileNameFor("Capture d'écran (12).PNG", new Date(2026, 11, 5, 9, 4, 7).getTime())).toBe("09h04m07-Capture-d-ecran-12.png");
    expect(fileNameFor("../../x.exe", new Date(2026, 11, 5, 9, 4, 7).getTime())).toMatch(/^09h04m07-[\w.-]+\.png$/);
  });
  it("refuses ids that leave the folder", () => {
    expect(safeId("trading/2026-12-05/09h04m07-a.png")).toBe(true);
    expect(safeId("gain/2026-12-05/../secret.png")).toBe(false);
    expect(safeId("../2026-12-05/a.png")).toBe(false);
    expect(safeId("autre/2026-12-05/a.png")).toBe(false);
    expect(safeId("gain/2026-12-05/a.exe")).toBe(false);
  });
  it("groups newest day first, pictures in time order", () => {
    const s = (day: string, at: number): YakaShot => ({ id: `gain/${day}/${at}.png`, tab: "gain", day, name: "", at, size: 0, url: "" });
    const g = groupByDay([s("2026-12-04", 5), s("2026-12-05", 9), s("2026-12-05", 3)]);
    expect(g.map((d) => d.day)).toEqual(["2026-12-05", "2026-12-04"]);
    expect(g[0].shots.map((x) => x.at)).toEqual([3, 9]);
  });
});

import { dayChange, parseYakaData, yakaCards, yakaSeries } from "../src/core/yakamon";

describe("yakamon data", () => {
  const data = parseYakaData({
    trading: [
      { day: "2026-12-05", time: "05:35:59", values: [
        { label: "Prix", value: 0.12, unit: "FLOWER", item: "Lumber" }, { label: "Annonces", value: 75, item: "Lumber" }] },
      { day: "2026-12-05", time: "06:02:06", values: [{ label: "Solde", value: 3632.41, unit: "FLOWER" }] },
      { day: "2026-12-06", time: "08:00:00", values: [{ label: "Prix", value: 0.15, unit: "FLOWER", item: "Lumber" }, { label: "oops", value: "x" }] },
      { day: "bad", values: [] },
    ],
    gain: "nope",
  });
  it("reads what it can", () => {
    expect(data.trading).toHaveLength(3);
    expect(data.gain).toBeUndefined();
  });
  it("makes one tile per item with its price first", () => {
    const cards = yakaCards(yakaSeries(data.trading!));
    const lumber = cards.find((c) => c.name === "Lumber")!;
    expect(lumber.main.label).toBe("Prix");
    expect(lumber.main.points.map((p) => p.value)).toEqual([0.12, 0.15]);
    expect(lumber.extra.map((s) => s.label)).toEqual(["Annonces"]);
    expect(dayChange(lumber.main)).toBeCloseTo(25);
    expect(cards.find((c) => c.name === "Solde")!.main.unit).toBe("FLOWER");
  });
});
