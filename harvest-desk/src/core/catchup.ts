import { dailyRates, type Rates } from "./engine";
import { type Farm, FarmView } from "./farm";

/**
 * Speed boosts that only change how often you act (feed, harvest): the measured rates hold
 * them only for the part of the window they were owned. `m` is the time multiplier from the game
 * code, `keys` the activity counters it speeds up.
 */
export const SPEED_RATES: Record<string, { m: number; keys: string[]; wearable?: boolean }> = {
  "Farm Dog": { m: 0.75, keys: ["Sheep Fed"] },
  "Dream Scarf": { m: 0.8, keys: ["Sheep Fed"], wearable: true },
  Mammoth: { m: 0.75, keys: ["Cow Fed"] },
  "Turbo Sprout": { m: 0.5, keys: ["Rice Harvested", "Olive Harvested", "Grape Harvested"] },
};

/** Boosts bought inside the rates window before readings recorded what is owned (`own`). */
export const ACQUIRED: Record<string, number> = { "Farm Dog": Date.parse("2026-12-22T08:00:00Z") };

export interface Snap { at: number; own?: string[]; farmActivity: Record<string, number> }

/** Speed boosts the farm has now: placed collectibles or worn wearables. */
export function ownedSpeed(farm: Farm): string[] {
  const v = new FarmView(farm);
  return Object.entries(SPEED_RATES).filter(([n, s]) => (s.wearable ? v.wears(n) : v.has(n))).map(([n]) => n);
}

/** Was this boost owned at that reading? Recorded since 22/12/2026; before, owned unless bought later. */
const ownedAt = (s: Snap, name: string, now: string[]) =>
  s.own ? s.own.includes(name) : now.includes(name) && !(ACQUIRED[name] && s.at < ACQUIRED[name]);

/**
 * Daily rates as if every speed boost owned today had been owned the whole window, so a new boost
 * counts at once. Measured = R × (s + (1 − s) / m) with s the share of time without it; the rate
 * with it is R / m, so the measured rate is multiplied by 1 / (s·m + 1 − s).
 */
export function farmRates(snaps: Snap[], farm?: Farm | null): { rates: Rates; days: number; boosted: Record<string, number> } {
  const { rates, days } = dailyRates(snaps);
  const boosted: Record<string, number> = {};
  if (!farm || snaps.length < 2) return { rates, days, boosted };
  const now = ownedSpeed(farm);
  const span = snaps[snaps.length - 1].at - snaps[0].at;
  if (span <= 0) return { rates, days, boosted };
  const out = { ...rates };
  for (const name of now) {
    let without = 0;
    for (let i = 1; i < snaps.length; i++) if (!ownedAt(snaps[i - 1], name, now)) without += snaps[i].at - snaps[i - 1].at;
    const s = without / span;
    if (s <= 0) continue;
    const { m, keys } = SPEED_RATES[name];
    const k = 1 / (s * m + 1 - s);
    for (const key of keys) if (out[key]) out[key] *= k;
    boosted[name] = s;
  }
  return { rates: out, days, boosted };
}
