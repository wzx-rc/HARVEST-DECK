import type { GlobalData } from "../core/global";
import type { ProcLog } from "../core/procs";
import type { Farm, Order } from "../core/farm";
import type { Market } from "../core/engine";
import type { LedgerEntry } from "../core/ledger";
import type { NftTrade } from "../core/nftActivity";
import type { TimerGroup } from "../core/timers";
import type { YakaData, YakaFile, YakaShot, YakaTab } from "../core/yakamon";

/** `mt`: Money Tree rank at that reading (recorded since 19/12/2026). */
/** `own`: speed boosts owned at that reading (recorded since 22/12/2026). */
export interface Snapshot { at: number; mt?: number; own?: string[]; farmActivity: Record<string, number> }

export interface AppState {
  /** "demo" when running in a browser with example data. */
  mode: "live" | "demo";
  status: "idle" | "loading" | "ready" | "error" | "needs-setup";
  error?: string;
  farmId?: number;
  username?: string;
  fetchedAt?: string;
  farm?: Farm;
  snapshots: Snapshot[];
  market?: Market;
  /** True while the nightly dump is being read to fill the history. */
  importing?: boolean;
  /** Every distinct delivery order seen, newest kept. */
  orders: Order[];
  /** FLOWER moves found between farm readings, plus the ones typed by hand. */
  ledger: LedgerEntry[];
  /** Pops of chance skills (Money Tree) seen between farm readings. */
  procs?: ProcLog;
  /** NFT purchases and sales, newest first. */
  nft?: NftTrade[];
}

/** A move typed by hand in the ledger tab, in dollars. */
export interface ManualEntry { at: number; usd: number; label: string }

/** An NFT trade typed by hand: price in FLOWER, and its $ value then when known. */
export interface ManualNft { at: number; side: "buy" | "sell"; item: string; flower: number; usd?: number }

export interface Settings { apiKey: string; farmId: string; apiBase: string }

/** What the desktop widget shows, and whether it pings when a group is fully ready. */
export interface WidgetConfig {
  groups: TimerGroup[];
  /** Groups that send a system notification when everything in them is ready. */
  notify: TimerGroup[];
  open: boolean;
  /** 0.4 to 1. */
  opacity: number;
  onTop: boolean;
  /** "auto": soonest to 100 % first. "custom": the order below. */
  order: "auto" | "custom";
  familyOrder: string[];
  groupOrder: TimerGroup[];
}

/** What the preload script exposes on window.harvest. */
export interface HarvestBridge {
  getState(): Promise<AppState>;
  /** Re-reads the farm; with `full`, the marketplace prices too. */
  refresh(full?: boolean): Promise<AppState>;
  importHistory(): Promise<AppState>;
  /** PC only: saves the history in a file for the iPhone and iPad app. The path, or null when cancelled. */
  exportHistory?(): Promise<string | null>;
  /** iPhone and iPad only: adds the history file made on the PC. */
  importBackup?(text: string): Promise<AppState>;
  getSettings(): Promise<Omit<Settings, "apiKey"> & { hasKey: boolean }>;
  saveSettings(s: Partial<Settings>): Promise<AppState>;
  onState(cb: (s: AppState) => void): () => void;
  openExternal(url: string): void;
  addEntry(e: ManualEntry): Promise<AppState>;
  removeEntry(id: string): Promise<AppState>;
  addNft(t: ManualNft): Promise<AppState>;
  /** Corrects a trade's price in FLOWER. */
  editNft(id: string, flower: number): Promise<AppState>;
  removeNft(id: string): Promise<AppState>;
  /** Yakamon screenshots filed by day on this computer. */
  yakaList(): Promise<YakaShot[]>;
  /** $ per FLOWER saved with each reading of the farm, oldest first. */
  flowerHistory(): Promise<{ at: number; usd: number }[]>;
  priceHistory(): Promise<{ at: number; prices: Record<string, number> }[]>;
  /** Daily counts of the whole game (players active, new farms), computed each night on GitHub. */
  globalData(): Promise<GlobalData | null>;
  /** Values read from the screenshots (yakamon/data.json). */
  yakaData(): Promise<YakaData>;
  yakaAdd(tab: YakaTab, files: YakaFile[]): Promise<YakaShot[]>;
  yakaRemove(id: string): Promise<YakaShot[]>;
  /** Opens a tab's folder, or one day's folder, in the file explorer. */
  yakaOpen(tab: YakaTab, day?: string): Promise<string>;
  /** Writes a renderer error to the crash journal. */
  log(level: "warn" | "error", where: string, message: string): void;
  /** Opens the folder that holds the crash journal. */
  openLogs(): Promise<string>;
  /** Custom title bar buttons. */
  windowAction(action: "minimize" | "maximize" | "close" | "pin" | "app"): void;
  onWindow(cb: (w: WindowInfo) => void): () => void;
  platform: string;
  getWidget(): Promise<WidgetConfig>;
  setWidget(patch: Partial<WidgetConfig>): Promise<WidgetConfig>;
  onWidget(cb: (w: WidgetConfig) => void): () => void;
  /** Asks the widget window to take this content height (capped to the screen). */
  fitWidget(height: number): void;
}

export interface WindowInfo { maximized: boolean; pinned: boolean }
