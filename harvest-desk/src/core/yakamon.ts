/**
 * Yakamon screenshots, kept on this computer and filed by day for a simple follow-up.
 * The app never talks to Yakkamon: its terms forbid tools on the game's private API,
 * so the only data here is what the player drops in themselves.
 */

/** The two data tabs, each with its own folder. */
export const YAKA_TABS = [
  { k: "trading", label: "Prix Trading" },
  { k: "gain", label: "SFL Gain" },
] as const;
export type YakaTab = (typeof YAKA_TABS)[number]["k"];
export const isYakaTab = (s: string): s is YakaTab => YAKA_TABS.some((t) => t.k === s);

/** A screenshot as the window sees it. */
export interface YakaShot {
  /** "<tab>/<day>/<file>": unique, and the path inside the Yakamon folder. */
  id: string;
  tab: YakaTab;
  /** Local day it is filed under, "2026-12-05". */
  day: string;
  name: string;
  /** When the picture was taken (the file's date), in ms. */
  at: number;
  size: number;
  /** Address the window can show it from. */
  url: string;
}

/** A dropped or pasted picture on its way to the folder. */
export interface YakaFile { name: string; at: number; data: ArrayBuffer }

export const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "gif", "bmp"] as const;
export const isImageName = (n: string) => IMAGE_EXT.includes((n.split(".").pop() ?? "").toLowerCase() as (typeof IMAGE_EXT)[number]);

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day, "YYYY-MM-DD". */
export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const isDayKey = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** File name inside the day folder: the time first so the folder sorts by hour, then a safe version of the name. */
export function fileNameFor(name: string, at: number): string {
  const d = new Date(at);
  const ext = (name.split(".").pop() ?? "png").toLowerCase();
  const base = name.replace(/\.[^.]*$/, "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "capture";
  return `${pad(d.getHours())}h${pad(d.getMinutes())}m${pad(d.getSeconds())}-${base}.${isImageName(name) ? ext : "png"}`;
}

/** True for a "<tab>/<day>/<file>" id that stays inside the Yakamon folder. */
export function safeId(id: string): boolean {
  const [tab, day, file, ...rest] = id.split("/");
  return !rest.length && isYakaTab(tab ?? "") && isDayKey(day ?? "") && !!file && !/[\\/]|^\.+$/.test(file) && isImageName(file);
}

/** Days, newest first, each with its pictures in the order they were taken. */
export function groupByDay(shots: YakaShot[]): { day: string; shots: YakaShot[] }[] {
  const m = new Map<string, YakaShot[]>();
  for (const s of shots) m.set(s.day, [...(m.get(s.day) ?? []), s]);
  return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, l]) => ({ day, shots: l.sort((a, b) => a.at - b.at) }));
}

/** "samedi 5 décembre", with the year when it is not this year's. */
export function dayLabel(day: string, now = Date.now()): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(y, m - 1, d);
  const s = t.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(y !== new Date(now).getFullYear() ? { year: "numeric" as const } : {}) });
  const today = dayKey(now), yest = dayKey(now - 86_400_000);
  return day === today ? `Aujourd'hui, ${s}` : day === yest ? `Hier, ${s}` : s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Values read from the screenshots (data.json next to them, written when Claude reads the pictures).
 * Prices and balances are in FLOWER. Labels used: "Prix", "Annonces", "Solde".
 */
export interface YakaValue { label: string; value: number; unit?: string; item?: string }
export interface YakaEntry { day: string; file?: string; time?: string; screen?: string; values: YakaValue[] }
export type YakaData = Partial<Record<YakaTab, YakaEntry[]>>;

export interface YakaPoint { day: string; time: string; value: number }
export interface YakaSeries { item?: string; label: string; unit: string; points: YakaPoint[] }
/** One tile: an item with its price first and its other numbers, or one value on its own (a balance). */
export interface YakaCard { name: string; main: YakaSeries; extra: YakaSeries[] }

const isFlower = (u?: string) => /flower/i.test(u ?? "");

/** Keeps the readable part of whatever was written, so a hand-edited file never breaks the tab. */
export function parseYakaData(raw: unknown): YakaData {
  const out: YakaData = {};
  if (!raw || typeof raw !== "object") return out;
  for (const { k } of YAKA_TABS) {
    const list = (raw as Record<string, unknown>)[k];
    if (!Array.isArray(list)) continue;
    out[k] = list.filter((e) => e && isDayKey(String(e.day)) && Array.isArray(e.values)).map((e) => ({
      day: String(e.day), file: e.file, time: typeof e.time === "string" ? e.time : "", screen: e.screen,
      values: e.values.filter((v: YakaValue) => v && typeof v.label === "string" && Number.isFinite(Number(v.value)))
        .map((v: YakaValue) => ({ label: v.label, value: Number(v.value), unit: v.unit ?? "", ...(v.item ? { item: String(v.item) } : {}) })),
    }));
  }
  return out;
}

/** One series per item and label, one point per day (the last reading of that day). */
export function yakaSeries(entries: YakaEntry[]): YakaSeries[] {
  const m = new Map<string, YakaSeries>();
  const sorted = [...entries].sort((a, b) => (a.day + (a.time ?? "")).localeCompare(b.day + (b.time ?? "")));
  for (const e of sorted) for (const v of e.values) {
    const key = `${v.item ?? ""}|${v.label}`;
    const s = m.get(key) ?? { ...(v.item ? { item: v.item } : {}), label: v.label, unit: isFlower(v.unit) ? "FLOWER" : "", points: [] };
    const p = { day: e.day, time: e.time ?? "", value: v.value };
    const last = s.points[s.points.length - 1];
    if (last?.day === e.day) s.points[s.points.length - 1] = p; else s.points.push(p);
    m.set(key, s);
  }
  return [...m.values()];
}

export function yakaCards(series: YakaSeries[]): YakaCard[] {
  const cards: YakaCard[] = [];
  const byItem = new Map<string, YakaSeries[]>();
  for (const s of series) {
    if (s.item) byItem.set(s.item, [...(byItem.get(s.item) ?? []), s]);
    else cards.push({ name: s.label, main: s, extra: [] });
  }
  for (const [item, l] of byItem) {
    const main = l.find((s) => s.unit === "FLOWER") ?? l[0];
    cards.push({ name: item, main, extra: l.filter((s) => s !== main) });
  }
  return cards;
}

/** Change from the day before, in %, or undefined with a single day. */
export function dayChange(s: YakaSeries): number | undefined {
  const n = s.points.length;
  if (n < 2 || !s.points[n - 2].value) return undefined;
  return (s.points[n - 1].value / s.points[n - 2].value - 1) * 100;
}
