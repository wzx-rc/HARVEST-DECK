import { describe, expect, it } from "vitest";
import fixture from "../src/demo/fixture.json";
import { currentChapter } from "../src/core/deliveries";
import { dailyRates, Engine, type Market } from "../src/core/engine";
import type { Farm } from "../src/core/farm";
import { evaluate } from "../src/core/scenarios";
import { ticketPlan, verdict } from "../src/core/tickets";

const farm = fixture.farm as unknown as Farm;
const market = fixture.market as Market;
const now = Date.parse("2026-11-11T22:00:00Z");

describe("chapter ticket days", () => {
  it("freezes ticket deliveries until the second Monday", () => {
    const c = currentChapter(now)!;
    expect(new Date(c.ticketsFrom).toISOString().slice(0, 10)).toBe("2026-11-09");
    expect(c.ticketDays).toBe(84);
  });
});

describe("ticketPlan", () => {
  const p = ticketPlan(farm, now)!;
  it("uses the chapter ticket and one delivery per NPC per day", () => {
    expect(p.ticket).toBe("Duende Cap");
    // 34 base tickets without Tywin, +2 VIP and +3 Duende set (worn by a farm hand) for each of the 10 NPCs.
    expect(p.perDay).toBe(84);
    expect(p.extras.find((x) => x.npc === "tywin")!.per).toBe(15);
    expect(p.doubles.known).toBe(4);
  });
  it("counts the weekly bounty board, its bonus and the chores", () => {
    const b = p.sources.find((s) => s.id === "bounties")!;
    expect(b.total).toBeGreaterThan(4000);
    expect(p.sources.find((s) => s.id === "chores")!.total).toBeGreaterThan(300);
  });
  it("says 2 × 9000 needs Tywin from 1134, the bounties paying +3 with the Duende set", () => {
    const v = verdict(p, 1134, 18000);
    expect(v.verdict).toBe("add");
    expect(v.toAdd).toEqual(["tywin"]);
    expect(v.missing).toBeGreaterThan(1000);
    expect(verdict(p, 1134, 9000).verdict).toBe("easy");
  });
  it("follows the deliveries you choose", () => {
    const all = ticketPlan(farm, now, new Set())!;
    expect(all.perDay).toBe(99);
    expect(all.extras).toHaveLength(0);
    // Without two NPCs, a goal that fits with all of them asks to add the cheaper one first.
    const some = ticketPlan(farm, now, new Set(["tywin", "bert"]))!;
    const goal = 1134 + verdict(some, 1134, 0).without + 100;
    const v = verdict(some, 1134, goal, { tywin: 0.5, bert: 0.1 });
    expect(v.verdict).toBe("add");
    expect(v.toAdd).toEqual(["bert"]);
  });
});

describe("Duende Hat", () => {
  it("speeds crops up by 1 / 0.9", () => {
    const { rates } = dailyRates(fixture.snapshots);
    const crops = new Engine(farm, rates, market).report().categories.crops.net;
    const d = evaluate(farm, rates, market).results.find((r) => r.option.id === "duende")!;
    expect(d.gainTotal).toBeCloseTo(crops * (1 / 0.9 - 1), 6);
    expect(d.cost).toBe(0);
  });
});

describe("ticket pace and spending", () => {
  it("measures tickets collected per day over the last week of readings", async () => {
    const { ticketPace } = await import("../src/core/tickets");
    const D = 86_400_000, t0 = Date.parse("2026-12-01T00:00:00Z");
    const snaps = [0, 3, 6, 10].map((d) => ({ at: t0 + d * D, farmActivity: { "Duende Cap Collected": 1000 + d * 150 } }));
    expect(ticketPace(snaps, "Duende Cap", t0 + 10 * D)!.perDay).toBeCloseTo(150);
    expect(ticketPace(snaps, "Duende Cap", t0 + 10 * D)!.days).toBeCloseTo(7);
    expect(ticketPace(snaps.slice(0, 1), "Duende Cap", t0)).toBeNull();
  });

  it("subtracts the chapter shop purchases priced in tickets", async () => {
    const { ticketsSpent } = await import("../src/core/tickets");
    const farm = { megastore: { purchases: { "Duende Monument": { chapter: "Cave Dwellers", count: 1 }, "Duende Pants": { chapter: "Cave Dwellers", count: 1 }, "Spa Hat": { chapter: "Salt Awakening", count: 1 } } } };
    expect(ticketsSpent(farm as never, "Cave Dwellers").total).toBe(4000);
  });
});
