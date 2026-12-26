import { contextBridge, ipcRenderer } from "electron";
import type { AppState, HarvestBridge, WidgetConfig, WindowInfo } from "../src/shared/types";

const bridge: HarvestBridge = {
  getState: () => ipcRenderer.invoke("state:get"),
  refresh: (full?: boolean) => ipcRenderer.invoke("state:refresh", full),
  importHistory: () => ipcRenderer.invoke("history:import"),
  exportHistory: () => ipcRenderer.invoke("history:export"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (s) => ipcRenderer.invoke("settings:save", s),
  onState: (cb) => {
    const h = (_e: unknown, s: AppState) => cb(s);
    ipcRenderer.on("state", h);
    return () => ipcRenderer.removeListener("state", h);
  },
  openExternal: (url) => ipcRenderer.send("open", url),
  addEntry: (e) => ipcRenderer.invoke("ledger:add", e),
  removeEntry: (id) => ipcRenderer.invoke("ledger:remove", id),
  addNft: (t) => ipcRenderer.invoke("nft:add", t),
  editNft: (id, flower) => ipcRenderer.invoke("nft:edit", id, flower),
  removeNft: (id) => ipcRenderer.invoke("nft:remove", id),
  yakaList: () => ipcRenderer.invoke("yakamon:list"),
  flowerHistory: () => ipcRenderer.invoke("flower:history"),
  priceHistory: () => ipcRenderer.invoke("prices:history"),
  globalData: () => ipcRenderer.invoke("global:data"),
  yakaData: () => ipcRenderer.invoke("yakamon:data"),
  yakaAdd: (tab, files) => ipcRenderer.invoke("yakamon:add", tab, files),
  yakaRemove: (id) => ipcRenderer.invoke("yakamon:remove", id),
  yakaOpen: (tab, day) => ipcRenderer.invoke("yakamon:open", tab, day),
  log: (level, where, message) => ipcRenderer.send("log", level, where, message),
  openLogs: () => ipcRenderer.invoke("log:open"),
  windowAction: (action) => ipcRenderer.send("window", action),
  onWindow: (cb) => {
    const h = (_e: unknown, w: WindowInfo) => cb(w);
    ipcRenderer.on("window", h);
    return () => ipcRenderer.removeListener("window", h);
  },
  platform: process.platform,
  getWidget: () => ipcRenderer.invoke("widget:get"),
  fitWidget: (height) => ipcRenderer.send("widget:fit", height),
  setWidget: (patch) => ipcRenderer.invoke("widget:set", patch),
  onWidget: (cb) => {
    const h = (_e: unknown, w: WidgetConfig) => cb(w);
    ipcRenderer.on("widget", h);
    return () => ipcRenderer.removeListener("widget", h);
  },
};

contextBridge.exposeInMainWorld("harvest", bridge);
