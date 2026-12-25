import { describe, expect, it } from "vitest";
import fixture from "../src/demo/fixture.json";
import { diffMeta, gains, ledgerFromMetas, thinMetas, type FarmMeta, type LedgerEntry } from "../src/core/ledger";

const meta = (p: Partial<FarmMeta>): FarmMeta => ({
  at: 0, usd: 0.1, balance: 100, withdrawn: 0, soldCount: 0, items: {}, flowerOrders: {}, delivered: {}, ...p,
});

describe("diffMeta", () => {
  it("splits a withdrawal, a FLOWER delivery and a purchase", () => {
    const a = meta({ flowerOrders: { o1: { npc: "guria", sfl: 1.5 } }, delivered: { guria: 3 } });
    const b = meta({ at: 1, balance: 100 - 50 + 1.5 - 20, withdrawn: 50, delivered: { guria: 4 }, items: { "Farm Dog": 1 } });
    const e = diffMeta(a, b);
    expect(e.map((x) => [x.kind, x.flower])).toEqual([["withdraw", -50], ["delivery", 1.5], ["purchase", -20]]);
    expect(e[2].detail).toBe("Farm Dog");
    expect(e[2].usd).toBeCloseTo(-2);
  });
  it("calls a rise a sale when the sold count moved", () => {
    expect(diffMeta(meta({}), meta({ at: 1, balance: 130, soldCount: 1 }))[0].kind).toBe("sale");
  });
  it("ignores dust", () => {
    expect(diffMeta(meta({}), meta({ at: 1, balance: 100.001 }))).toEqual([]);
  });
});

describe("ledgerFromMetas on the example farm", () => {
  const l = ledgerFromMetas(fixture.metas as FarmMeta[]);
  it("finds the Farm Dog purchase", () => {
    const dog = l.find((e) => e.detail?.includes("Farm Dog"))!;
    expect(dog.kind).toBe("purchase");
    expect(dog.flower!).toBeLessThan(-1500);
  });
  it("adds up to the balance change", () => {
    const m = fixture.metas as FarmMeta[];
    const sum = l.reduce((a, e) => a + (e.flower ?? 0), 0);
    expect(sum).toBeCloseTo(m[m.length - 1].balance - m[0].balance, 6);
  });
});

describe("thinMetas", () => {
  it("keeps one reading per hour", () => {
    const h = 3_600_000;
    const t = thinMetas([meta({ at: 10 }), meta({ at: 20 }), meta({ at: h + 5 })], 2 * h);
    expect(t.map((m) => m.at)).toEqual([20, h + 5]);
  });
});

describe("gains", () => {
  const e = (kind: LedgerEntry["kind"], flower: number, nft?: boolean): LedgerEntry => ({ id: kind + flower, at: 0, kind, flower, usd: flower * 0.1, label: "", nft });
  const list = [e("withdraw", -50), e("delivery", 3), e("income", 10), e("spend", -4), e("purchase", -100, true), e("sale", 40, true), e("sale", 6),
    { id: "m", at: 0, kind: "manual" as const, usd: -1, label: "" }];
  it("leaves NFT trades and withdrawals out by default", () => {
    const g = gains(list, false, 0.1);
    expect([g.made, g.spent, g.gain, g.out, g.nftSold, g.nftBought]).toEqual([19, 14, 5, 50, 40, 100]);
  });
  it("counts NFT trades when asked", () => {
    const g = gains(list, true, 0.1);
    expect([g.made, g.spent, g.gain]).toEqual([59, 114, -55]);
  });
});

describe("diffMeta NFT flag", () => {
  it("flags a purchase that brought an NFT, not plain spending", () => {
    expect(diffMeta(meta({}), meta({ at: 1, balance: 80, items: { "Farm Dog": 1 } }))[0].nft).toBe(true);
    expect(diffMeta(meta({}), meta({ at: 1, balance: 80 }))[0].nft).toBeUndefined();
  });
});

import { resourceSales } from "../src/core/ledger";
describe("resource sales", () => {
  it("averages resource sales without NFT trades", () => {
    const D = 86_400_000, now = Date.parse("2026-12-25T20:00:00Z");
    const e = (d: number, kind: any, flower: number, nft?: boolean) => ({ id: `${d}${kind}`, at: now - d * D, kind, flower, usd: 0, label: "", ...(nft ? { nft } : {}) });
    const s = resourceSales([e(20, "income", 1), e(1, "sale", 14), e(2, "sale", 7), e(3, "sale", 500, true), e(1, "spend", -30)], now);
    expect(s.avg7).toBeCloseTo(3, 5);
    expect(s.days.at(-2)!.fl).toBeGreaterThan(0);
  });
});

import { diffMeta } from "../src/core/ledger";
describe("NFT listing sold", () => {
  it("counts the sale as an NFT trade when our NFT listing closes", () => {
    const m = (at: number, balance: number, trades: any, sold: number) => ({ at, usd: 0.1, balance, withdrawn: 0, soldCount: sold, items: {}, flowerOrders: {}, delivered: {}, trades, buds: true as const });
    const out = diffMeta(m(0, 100, { x: { kind: "listing", items: { "Farm Dog": 1 }, sfl: 2740 } }, 5), m(1, 2566, {}, 6));
    expect(out[0].kind).toBe("sale");
    expect(out[0].nft).toBe(true);
  });
});
