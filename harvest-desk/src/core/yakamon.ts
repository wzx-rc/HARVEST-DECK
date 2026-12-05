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
