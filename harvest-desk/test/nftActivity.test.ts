import { describe, expect, it } from "vitest";
import { diffMeta, restBetween, type FarmMeta } from "../src/core/ledger";
import { marketUrl, mergeTrades, metaTrades, tradesBetween } from "../src/core/nftActivity";

const H = 3_600_000;
const meta = (at: number, balance: number, items: Record<string, number>, trades?: FarmMeta["trades"], extra: Partial<FarmMeta> = {}): FarmMeta => ({
  at, usd: 0.13, balance, withdrawn: 0, soldCount: 10, items, flowerOrders: {}, delivered: {}, trades, buds: true, ...extra,
});
const between = (a: FarmMeta, b: FarmMeta) => tradesBetween(a, b, restBetween(a, b));

describe("metaTrades", () => {
  it("keeps offers and listings for NFTs only, wearables under the ledger's key", () => {
    const t = metaTrades({
      listings: {
        w: { collection: "collectibles", items: { Wool: 200 }, sfl: 11.5 },
        f: { collection: "collectibles", items: { "Frozen Cow": 1 }, sfl: 120, tax: 12 },
        b: { collection: "buds", items: { "Bud #2500": 1 }, sfl: 2400, tax: 240 },
      },
      offers: { l: { collection: "wearables", items: { "Lava Swimwear": 1 }, sfl: 5500 } },
    });
    expect(Object.keys(t).sort()).toEqual(["b", "f", "l"]);
    expect(t.l).toEqual({ kind: "offer", items: { "👕 Lava Swimwear": 1 }, sfl: 5500 });
  });
});

describe("tradesBetween", () => {
  it("prices a purchase made through our offer at the offer's price (Lava Swimwear, 30 Nov)", () => {
    const a = meta(0, 6729.4, {}, { l: { kind: "offer", items: { "👕 Lava Swimwear": 1 }, sfl: 5500 } });
    const b = meta(8 * H, 1229.4 + 300, { "👕 Lava Swimwear": 1 }, {});
    const [t] = between(a, b);
    expect(t).toMatchObject({ side: "buy", item: "Lava Swimwear", collection: "wearables", flower: 5500, how: "offer", rate: 0.13 });
  });

  it("prices a sale through our listing, dated when it was filled, with the tax taken off", () => {
    const a = meta(0, 100, { "Frozen Cow": 1 }, { f: { kind: "listing", items: { "Frozen Cow": 1 }, sfl: 120, tax: 12 } });
    const b = meta(H, 100, {}, { f: { kind: "listing", items: { "Frozen Cow": 1 }, sfl: 120, tax: 12, done: H / 2 } });
    const [t] = between(a, b);
    expect(t).toMatchObject({ side: "sell", item: "Frozen Cow", flower: 120, net: 108, how: "listing", at: H / 2 });
  });

  it("estimates an instant purchase from the FLOWER spent in the same hour, never over a long gap", () => {
    const a = meta(0, 1000, {});
    const b = meta(H, 700, { Nancy: 1 });
    expect(between(a, b)[0]).toMatchObject({ flower: 300, how: "estimate" });
    expect(between(a, { ...b, at: 10 * H })[0]).toMatchObject({ how: "unknown" });
    expect(between(a, { ...b, at: 10 * H })[0].flower).toBeUndefined();
  });

  it("does not take a Bud for a purchase when the older reading did not list Buds", () => {
    const a = meta(0, 1000, {}, undefined, { buds: undefined });
    const b = meta(H, 1000, { "Bud #2500": 1 });
    expect(between(a, b)).toEqual([]);
    expect(diffMeta(a, b).some((e) => e.nft)).toBe(false);
  });
});

describe("tradesBetween filters", () => {
  const floors: Record<string, number> = { "Easter Bunny": 19, "Black Sheep Onesie": 2324, "Rock Golem": 363 };
  const floorOf = (k: string) => floors[k.replace("👕 ", "")];

  it("leaves out resources and items priced near the ledger's 20 FL line", () => {
    const a = meta(0, 1000, { Parsnip: 200, "Easter Bunny": 1 }, {});
    const b = meta(H, 1100, {}, {});
    expect(tradesBetween(a, b, restBetween(a, b), floorOf)).toEqual([]);
  });

  it("between older readings, drops items that appear with no FLOWER spent", () => {
    const a = meta(0, 1000, {}, undefined);
    const b = meta(20 * H, 1200, { "👕 Black Sheep Onesie": 1 }, undefined);
    expect(tradesBetween(a, b, restBetween(a, b), floorOf)).toEqual([]);
  });

  it("between older readings, drops a batch of items whose total the FLOWER spent does not cover", () => {
    const a = meta(0, 1000, {}, undefined);
    const b = meta(20 * H, 600, { "👕 Black Sheep Onesie": 1, "Rock Golem": 1 }, undefined);
    expect(tradesBetween(a, b, restBetween(a, b), floorOf)).toEqual([]);
  });

  it("keeps a purchase over a long gap when the FLOWER spent matches, with the time window", () => {
    const a = meta(0, 1000, {}, undefined);
    const b = meta(20 * H, 600, { "Rock Golem": 1 }, {});
    const [t] = tradesBetween(a, b, restBetween(a, b), floorOf);
    expect(t).toMatchObject({ item: "Rock Golem", how: "unknown", after: 0, at: 20 * H });
  });
});

describe("mergeTrades", () => {
  it("keeps a corrected price and does not add the same trade twice", () => {
    const first = between(meta(0, 1000, {}), meta(H, 700, { Nancy: 1 }));
    const edited = first.map((t) => ({ ...t, flower: 290, edited: true }));
    const again = between(meta(0.5 * H, 1000, {}), meta(1.5 * H, 700, { Nancy: 1 }));
    const out = mergeTrades(edited, again);
    expect(out).toHaveLength(1);
    expect(out[0].flower).toBe(290);
  });
});

describe("marketUrl", () => {
  it("opens the item's marketplace page", () => {
    expect(marketUrl({ item: "Lava Swimwear", collection: "wearables" })).toBe("https://sunflower-land.com/play/#/marketplace/wearables/481");
    expect(marketUrl({ item: "Bud #2500", collection: "buds" })).toBe("https://sunflower-land.com/play/#/marketplace/buds/2500");
    expect(marketUrl({ item: "Farm Dog", collection: "collectibles" })).toBe("https://sunflower-land.com/play/#/marketplace/collectibles/406");
  });
});
