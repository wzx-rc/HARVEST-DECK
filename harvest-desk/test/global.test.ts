import { describe, expect, it } from "vitest";
import { createdSeries, globalHealth, type GlobalData } from "../src/core/global";

const day = (a1: number) => ({ total: 800_000, a1, a7: a1 * 1.2, a30: a1 * 1.7, a90: a1 * 3, bl: 100, ret: 0.3 });
const created = (n: (i: number) => number) => Object.fromEntries([...Array(40)].map((_, i) => [new Date(Date.UTC(2026, 10, 15 + i)).toISOString().slice(0, 10), n(i)]));

describe("global health", () => {
  it("says the game grows when new players and actives rise", () => {
    const d: GlobalData = { days: { "2026-12-17": day(20_000), "2026-12-24": day(23_000) }, created: created((i) => (i < 33 ? 200 : 300)) };
    const h = globalHealth(d)!;
    expect(h.new7).toBe(300);
    expect(h.new30).toBe(200);
    expect(h.activeChange).toBeCloseTo(0.15, 5);
    expect(h.trend).toBe("up");
  });
  it("says it stalls when nothing moves, and drops when players leave", () => {
    expect(globalHealth({ days: { "2026-12-17": day(20_000), "2026-12-24": day(20_200) }, created: created(() => 200) })!.trend).toBe("flat");
    expect(globalHealth({ days: { "2026-12-17": day(20_000), "2026-12-24": day(17_000) }, created: created((i) => (i < 33 ? 200 : 150)) })!.trend).toBe("down");
  });
  it("has no verdict without a reading, and averages new farms over 7 days", () => {
    expect(globalHealth({ days: {}, created: {} })).toBeNull();
    expect(createdSeries({ days: {}, created: created((i) => i) }).at(-1)!.avg7).toBe(36);
  });
});
