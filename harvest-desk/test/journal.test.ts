import { describe, expect, it } from "vitest";
import fixture from "../src/demo/fixture.json";
import { applyReading, emptyJournal, makeBackup, mergeBackup, mergeSnapshots, parseBackup, trimActivity } from "../src/core/journal";

const fx = fixture as any, H = 3_600_000, now = Date.parse(fx.fetchedAt);

describe("journal", () => {
  it("keeps the engine's counters, the prices and the orders of a reading", () => {
    const j = applyReading(emptyJournal(), now, fx.farm, fx.market, now);
    expect(j.snapshots).toHaveLength(1);
    expect(j.metas[0].prices).toBeTruthy();
    expect(j.orders.length).toBe((fx.farm.delivery?.orders ?? []).filter((o: any) => Object.keys(o.items ?? {}).length).length);
    expect(trimActivity({ "Wheat Harvested": 3, "Coins Earned": 9 })).toEqual({ "Wheat Harvested": 3 });
  });

  it("reads an old dump without today's prices nor a gap in the pops", () => {
    const j = applyReading(emptyJournal(), now - 48 * H, fx.farm, fx.market, now);
    expect(j.metas[0].prices).toBeUndefined();
    expect(j.procs).toBeNull();
  });

  it("keeps one snapshot per hour, the added one first, for 35 days", () => {
    const s = (at: number, v: number) => ({ at, farmActivity: { "Wheat Harvested": v } });
    const t = Math.floor(now / H) * H;
    const out = mergeSnapshots([s(t + 1, 1), s(t - 40 * 24 * H, 0)], [s(t + 2, 2)], t + 3);
    expect(out.map((x) => x.farmActivity["Wheat Harvested"])).toEqual([2]);
  });
});

describe("history from the PC", () => {
  const pc = {
    ...applyReading({ ...emptyJournal(), metas: fx.metas }, now, fx.farm, fx.market, now),
    manual: [{ id: "m-1", at: now, usd: 5, label: "Test" }],
    nfts: [{ id: "m-2", at: now - H, side: "buy", item: "Nancy", collection: "collectibles", qty: 1, flower: 92, how: "manual" } as any,
      { id: "m-3", at: now - H, side: "buy", item: "Nancy", collection: "collectibles", qty: 1, flower: 95, how: "manual" } as any],
  };
  const text = JSON.stringify(makeBackup(pc, { trading: [{ day: "2026-12-25", values: [{ label: "Solde", value: 3992.22 }] }] }, now));

  it("comes back whole, and importing twice counts nothing twice", () => {
    const b = parseBackup("\uFEFF" + text);
    expect(b.yakamon.trading).toHaveLength(1);
    const once = mergeBackup(emptyJournal(), b, now), twice = mergeBackup(once, b, now);
    expect(once.metas).toHaveLength(pc.metas.length);
    expect(once.nfts).toHaveLength(2);
    expect(twice).toEqual(once);
  });

  it("keeps what was typed on the phone", () => {
    const mine = { ...emptyJournal(), manual: [{ id: "m-9", at: now, usd: 1, label: "Tel" }] };
    expect(mergeBackup(mine, parseBackup(text), now).manual.map((m) => m.id).sort()).toEqual(["m-1", "m-9"]);
  });

  it("refuses another file", () => {
    expect(() => parseBackup("{}")).toThrow(/historique/);
    expect(() => parseBackup("bonjour")).toThrow(/historique/);
  });
});
