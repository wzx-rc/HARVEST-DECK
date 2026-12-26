/**
 * The iPhone and iPad side of window.harvest: what electron/main.ts does on the PC, run in the page.
 * Swift (ios/HarvestDesk/Sources/Bridge.swift) only keeps the files, calls the game's API with the
 * key from the keychain (the page never reads it back), shows the notifications and feeds the widget.
 */
import type { Market } from "../core/engine";
import type { GlobalData } from "../core/global";
import { applyReading, emptyJournal, type Journal, journalLedger, mergeBackup, mergeSnapshots, nearestRate, parseBackup, trimActivity } from "../core/journal";
import { parseMarket } from "../core/market";
import { collectionFor, mergeTrades } from "../core/nftActivity";
import { mergeRemoteReads, parseRemoteReads } from "../core/procs";
import { farmTimers, summarize, TIMER_FAMILIES, TIMER_GROUPS } from "../core/timers";
import { dayKey, fileNameFor, isImageName, isYakaTab, parseYakaData, safeId, type YakaData, type YakaShot } from "../core/yakamon";
import type { AppState, HarvestBridge, WidgetConfig } from "../shared/types";
import { subLine } from "../ui/widget/timerText";
import { WIDGET_DEFAULT } from "../ui/widget/timerUi";

/** One call to Swift. Texts in, text (or null) out. */
export type Native = (op: string, args?: Record<string, unknown>) => Promise<string | null>;

const FARM_EVERY = 10 * 60_000;
const MARKET_EVERY = 6 * 3_600_000;
const REMOTE_EVERY = 3_600_000;
/** The community API takes about one call every 5 s. */
const API_GAP = 5500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Swift's message handler when the page runs inside the iOS app. */
export function nativeHost(): Native | undefined {
  const h = (window as any).webkit?.messageHandlers?.harvest;
  return h ? (op, args) => h.postMessage({ op, ...args }) : undefined;
}

export function createPhone(native: Native, apiGap = API_GAP): HarvestBridge {
  let state: AppState = { mode: "live", status: "idle", snapshots: [], orders: [], ledger: [] };
  let j: Journal = emptyJournal();
  let farmId = "", hasKey = false, marketAt = 0, farmAt = 0, remoteAt = 0;
  let shots: Omit<YakaShot, "url">[] = [];
  let widgetCfg: WidgetConfig = WIDGET_DEFAULT;
  const listeners = new Set<(s: AppState) => void>();
  const widgetListeners = new Set<(w: WidgetConfig) => void>();

  const read = async <T,>(name: string, fallback: T): Promise<T> => {
    try { const t = await native("read", { name }); return t ? JSON.parse(t) as T : fallback; } catch { return fallback; }
  };
  const write = (name: string, v: unknown) => native("write", { name, text: JSON.stringify(v) });
  const log = (level: string, where: string, message: string) => { void native("log", { level, where, message }).catch(() => {}); };

  const publish = (patch: Partial<AppState>) => {
    state = { ...state, ...patch };
    for (const cb of listeners) cb(state);
    return state;
  };
  const history = (): Partial<AppState> => ({
    snapshots: j.snapshots, orders: j.orders, ledger: journalLedger(j), procs: j.procs ?? undefined, nft: j.nfts.filter((t) => !t.hidden),
  });
  const saveJournal = async (next: Journal) => { j = next; await write("journal.json", j); return publish(history()); };

  /** What the home screen widget and the notifications need. */
  async function pushTimers() {
    if (!state.farm) return;
    const now = Date.now(), timers = farmTimers(state.farm);
    const subs = Object.fromEntries(summarize(timers, now).map((g) => [g.key, subLine(g.key, g.what, g.total)]));
    const snapshot = {
      at: farmAt || now, timers, meta: TIMER_GROUPS, families: TIMER_FAMILIES, subs, follow: widgetCfg.groups, username: state.username,
    };
    const alerts = widgetCfg.notify.flatMap((key) => {
      const times = timers.filter((t) => t.group === key && t.readyAt !== null).map((t) => t.readyAt!);
      const at = Math.max(0, ...times);
      const label = TIMER_GROUPS.find((g) => g.key === key)?.label;
      return at > now && label ? [{ id: key, at, title: `${label} : tout est prêt`, body: `${times.length} prêt${times.length > 1 ? "s" : ""} à récolter.` }] : [];
    });
    await native("widget", { text: JSON.stringify(snapshot) });
    await native("alerts", { text: JSON.stringify(alerts) });
  }
  const tryTimers = () => pushTimers().catch((e) => log("warn", "widget", String(e)));

  const loaded = (async () => {
    farmId = (await read<{ farmId?: string }>("settings.json", {})).farmId ?? "";
    hasKey = (await native("hasKey")) === "1";
    j = { ...emptyJournal(), ...(await read<Partial<Journal>>("journal.json", {})) };
    shots = await read("shots.json", []);
    widgetCfg = { ...WIDGET_DEFAULT, ...(await read<Partial<WidgetConfig>>("widget-config.json", {})) };
    const f = await read<{ farm: any; id: number; at: number } | null>("farm.json", null);
    const m = await read<{ at: number; market: Market } | null>("market.json", null);
    marketAt = m?.at ?? 0;
    farmAt = f?.at ?? 0;
    state = {
      ...state, ...history(), market: m?.market,
      ...(f ? { farm: { ...f.farm, id: Number(f.id) }, farmId: Number(f.id), username: f.farm.username, fetchedAt: new Date(farmAt).toISOString() } : {}),
      status: f && m ? "ready" : hasKey && farmId ? "idle" : "needs-setup",
    };
    await tryTimers();
  })().catch((e) => {
    log("error", "load", String(e));
    state = { ...state, status: "error", error: "Les données gardées sur cet appareil n'ont pas pu être lues." };
  });

  let running: Promise<AppState> | null = null;
  function refresh(full = false): Promise<AppState> {
    if (running) return full ? running.then(() => refresh(true)) : running;
    const job = refreshNow(full).finally(() => { if (running === job) running = null; });
    running = job;
    return job;
  }

  async function refreshNow(full: boolean): Promise<AppState> {
    await loaded;
    if (!hasKey || !farmId) return publish({ status: state.farm && state.market ? "ready" : "needs-setup" });
    publish({ status: "loading", error: undefined });
    try {
      const res = JSON.parse((await native("farm", { id: farmId }))!);
      let market = state.market;
      if (full || !market || Date.now() - marketAt > MARKET_EVERY) {
        await sleep(apiGap);
        market = parseMarket(JSON.parse((await native("market"))!));
        marketAt = Date.now();
        await write("market.json", { at: marketAt, market });
      }
      farmAt = Date.now();
      await write("farm.json", { farm: res.farm, id: Number(res.id), at: farmAt });
      j = applyReading(j, farmAt, res.farm, market, farmAt);
      await write("journal.json", j);
      publish({
        status: "ready", farm: { ...res.farm, id: Number(res.id) }, farmId: Number(res.id), username: res.farm.username,
        fetchedAt: new Date(farmAt).toISOString(), market, ...history(),
      });
      await tryTimers();
      if (full || Date.now() - remoteAt > REMOTE_EVERY) await pullRemote();
      return state;
    } catch (e) {
      log("error", "refresh", String(e));
      return publish({ status: "error", error: messageOf(e) });
    }
  }

  /** Counters and Money Tree pops read by GitHub, phone on or not. Offline: nothing changes. */
  async function pullRemote() {
    try {
      const [snaps, reads] = await Promise.all([native("remote", { name: "snapshots.json" }), native("remote", { name: "reads.jsonl" })]);
      if (!snaps && !reads) return;
      let next = j;
      if (snaps) {
        const rows = (JSON.parse(snaps) as { at: number; farmActivity: Record<string, number> }[]).map((s) => ({ at: s.at, farmActivity: trimActivity(s.farmActivity) }));
        next = { ...next, snapshots: mergeSnapshots(rows, next.snapshots, Date.now()) };
      }
      if (reads) next = { ...next, procs: mergeRemoteReads(next.procs, parseRemoteReads(reads)) };
      remoteAt = Date.now();
      await saveJournal(next);
    } catch (e) { log("warn", "remote", String(e)); }
  }

  // On opening, back on screen, and every 10 minutes while it stays there.
  const wake = () => { if (hasKey && farmId && document.visibilityState === "visible" && Date.now() - farmAt > 60_000) void refresh(); };
  document.addEventListener("visibilitychange", wake);
  setInterval(() => { if (Date.now() - farmAt > FARM_EVERY) wake(); }, 60_000);
  void loaded.then(wake);

  const withUrl = () => shots.map((s) => ({ ...s, url: `files/yakamon/${s.id.split("/").map(encodeURIComponent).join("/")}` }));

  return {
    platform: "ios",
    getState: () => loaded.then(() => state),
    refresh,
    importHistory: async () => state,
    onState: (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    openExternal: (url) => { void native("open", { url }); },
    getSettings: async () => { await loaded; return { farmId, apiBase: "", hasKey }; },
    saveSettings: async (s) => {
      await loaded;
      if (s.apiKey) { await native("setKey", { text: s.apiKey }); hasKey = true; }
      if (s.farmId) { farmId = s.farmId; await write("settings.json", { farmId }); }
      return refresh(true);
    },
    importBackup: async (text) => {
      await loaded;
      const b = parseBackup(text);
      // An older file never replaces the Yakamon values of a newer one.
      const cur = await read<{ at: number; data: YakaData } | null>("yakamon.json", null);
      if (Object.keys(b.yakamon).length && b.at >= (cur?.at ?? 0)) await write("yakamon.json", { at: b.at, data: b.yakamon });
      return saveJournal(mergeBackup(j, b, Date.now()));
    },
    addEntry: async (m) => {
      if (!Number.isFinite(m.usd) || !Number.isFinite(m.at)) return state;
      return saveJournal({ ...j, manual: [...j.manual, { id: `m-${Date.now()}`, at: m.at, usd: m.usd, label: m.label.slice(0, 120) }] });
    },
    removeEntry: async (id) => saveJournal({ ...j, manual: j.manual.filter((m) => m.id !== id) }),
    addNft: async (m) => {
      const collection = collectionFor(m.item.trim());
      if (!collection || !Number.isFinite(m.at) || !(m.flower > 0)) return state;
      const rate = m.usd && m.usd > 0 ? m.usd / m.flower : nearestRate(j.metas, m.at, state.market?.flowerUsd);
      return saveJournal({ ...j, nfts: mergeTrades(j.nfts, [{
        id: `m-${Date.now()}`, at: m.at, side: m.side, item: m.item.trim(), collection, qty: 1, flower: m.flower,
        ...(m.side === "sell" ? { net: m.flower * 0.9 } : {}), rate, how: "manual", ...(m.usd ? {} : { rateGuess: true }),
      }]) });
    },
    editNft: async (id, flower) => (flower > 0
      ? saveJournal({ ...j, nfts: j.nfts.map((t) => (t.id === id ? { ...t, flower, ...(t.side === "sell" ? { net: flower * 0.9 } : {}), edited: true } : t)) })
      : state),
    removeNft: async (id) => saveJournal({ ...j, nfts: j.nfts.flatMap((t) => (t.id !== id ? [t] : t.how === "manual" ? [] : [{ ...t, hidden: true }])) }),
    flowerHistory: async () => { await loaded; return j.metas.filter((m) => m.usd > 0).map((m) => ({ at: m.at, usd: m.usd })); },
    priceHistory: async () => { await loaded; return j.metas.filter((m) => m.prices && Object.keys(m.prices).length).map((m) => ({ at: m.at, prices: m.prices! })); },
    globalData: async () => {
      const old = await read<GlobalData | null>("global.json", null);
      try {
        const data = JSON.parse((await native("remote", { name: "global.json" })) ?? "null") as GlobalData | null;
        if (!data?.days) return old;
        const merged = { days: { ...old?.days, ...data.days }, created: { ...old?.created, ...data.created } };
        await write("global.json", merged);
        return merged;
      } catch { return old; }
    },
    yakaList: async () => { await loaded; return withUrl(); },
    yakaData: async () => parseYakaData((await read<{ data?: unknown } | null>("yakamon.json", null))?.data ?? {}),
    yakaAdd: async (tab, files) => {
      await loaded;
      if (!isYakaTab(tab)) return withUrl();
      for (const f of files) {
        if (!isImageName(f.name)) continue;
        const day = dayKey(f.at);
        let name = fileNameFor(f.name, f.at);
        for (let i = 2; shots.some((s) => s.id === `${tab}/${day}/${name}`); i++) name = name.replace(/(-\d+)?(\.\w+)$/, `-${i}$2`);
        const id = `${tab}/${day}/${name}`;
        await native("writeData", { name: `yakamon/${id}`, base64: await base64(f.data) });
        shots = [...shots, { id, tab, day, name, at: f.at, size: f.data.byteLength }];
      }
      await write("shots.json", shots);
      return withUrl();
    },
    yakaRemove: async (id) => {
      if (safeId(id)) {
        await native("remove", { name: `yakamon/${id}` });
        shots = shots.filter((s) => s.id !== id);
        await write("shots.json", shots);
      }
      return withUrl();
    },
    yakaOpen: async () => "",
    log,
    openLogs: async () => "",
    windowAction: () => {},
    onWindow: () => () => {},
    getWidget: async () => { await loaded; return widgetCfg; },
    setWidget: async (patch) => {
      const asks = !!patch.notify?.some((k) => !widgetCfg.notify.includes(k));
      widgetCfg = { ...widgetCfg, ...patch };
      await write("widget-config.json", widgetCfg);
      if (asks) await native("askAlerts").catch(() => null);
      await tryTimers();
      for (const cb of widgetListeners) cb(widgetCfg);
      return widgetCfg;
    },
    onWidget: (cb) => { widgetListeners.add(cb); return () => { widgetListeners.delete(cb); }; },
    fitWidget: () => {},
  };
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error: /, "");

function base64(data: ArrayBuffer): Promise<string> {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () => ko(r.error);
    r.readAsDataURL(new Blob([data]));
  });
}
