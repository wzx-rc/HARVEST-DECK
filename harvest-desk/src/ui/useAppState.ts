import { useCallback, useEffect, useState } from "react";
import { ledgerFromMetas, type LedgerEntry } from "../core/ledger";
import type { AppState, HarvestBridge, ManualEntry, ManualNft } from "../shared/types";
import { collectionFor, type NftTrade } from "../core/nftActivity";

declare global { interface Window { harvest?: HarvestBridge } }

/** The Electron bridge, or undefined when the page runs in a plain browser. */
export const bridge = (): HarvestBridge | undefined => window.harvest;

/** True inside the iPhone and iPad app. */
export const isPhone = () => bridge()?.platform === "ios";

const sortLedger = (l: LedgerEntry[]) => [...l].sort((a, b) => b.at - a.at);

async function demoState(): Promise<AppState> {
  const { metas, ...f } = (await import("../demo/fixture.json")).default as any;
  return { mode: "demo", status: "ready", ...f, ledger: sortLedger(ledgerFromMetas(metas)), nft: demoNft(Date.parse(f.fetchedAt), f.market?.flowerUsd ?? 0.13) };
}

/** Example trades for the browser preview. */
function demoNft(now: number, rate: number): NftTrade[] {
  const t = (d: number, side: NftTrade["side"], item: string, flower: number, how: NftTrade["how"], r = rate): NftTrade => ({
    id: `demo-${item}`, at: now - d * 86_400_000, side, item, collection: collectionFor(item) ?? "collectibles", qty: 1, flower,
    ...(side === "sell" ? { net: flower * 0.9 } : {}), rate: r, how,
  });
  return [
    t(0.2, "buy", "Lava Swimwear", 5500, "offer"),
    t(6, "sell", "Golden Spatula", 1160, "listing", rate * 1.04),
    t(19, "buy", "Nancy", 92, "estimate", rate * 1.08),
    t(55, "sell", "Turbo Sprout", 5800, "manual", rate * 1.2),
  ];
}

/** App state from the main process, or the bundled example farm outside Electron. */
export function useAppState() {
  const [state, setState] = useState<AppState>({ mode: "live", status: "idle", snapshots: [], orders: [], ledger: [] });

  useEffect(() => {
    const b = bridge();
    if (!b) { demoState().then(setState); return; }
    b.getState().then(setState);
    return b.onState(setState);
  }, []);

  const refresh = useCallback((full = false) => {
    const b = bridge();
    if (!b) { setState((s) => ({ ...s, status: "loading" })); demoState().then(setState); return; }
    b.refresh(full).then(setState);
  }, []);
  const importHistory = useCallback(() => { bridge()?.importHistory().then(setState); }, []);
  /** In the demo, hand-typed moves live in memory only. */
  const addEntry = useCallback((e: ManualEntry) => {
    const b = bridge();
    if (b) b.addEntry(e).then(setState);
    else setState((s) => ({ ...s, ledger: sortLedger([...s.ledger, { id: `m-${Date.now()}`, kind: "manual", ...e }]) }));
  }, []);
  const removeEntry = useCallback((id: string) => {
    const b = bridge();
    if (b) b.removeEntry(id).then(setState);
    else setState((s) => ({ ...s, ledger: s.ledger.filter((x) => x.id !== id) }));
  }, []);
  const addNft = useCallback((t: ManualNft) => {
    const b = bridge();
    if (b) { b.addNft(t).then(setState); return; }
    const collection = collectionFor(t.item);
    if (!collection) return;
    setState((s) => ({ ...s, nft: [...(s.nft ?? []), { id: `m-${Date.now()}`, at: t.at, side: t.side, item: t.item, collection, qty: 1, flower: t.flower,
      ...(t.side === "sell" ? { net: t.flower * 0.9 } : {}), rate: t.usd ? t.usd / t.flower : s.market?.flowerUsd, how: "manual" as const, ...(t.usd ? {} : { rateGuess: true }) }] }));
  }, []);
  const editNft = useCallback((id: string, flower: number) => {
    const b = bridge();
    if (b) { b.editNft(id, flower).then(setState); return; }
    setState((s) => ({ ...s, nft: s.nft?.map((t) => (t.id === id ? { ...t, flower, ...(t.side === "sell" ? { net: flower * 0.9 } : {}), edited: true } : t)) }));
  }, []);
  const removeNft = useCallback((id: string) => {
    const b = bridge();
    if (b) { b.removeNft(id).then(setState); return; }
    setState((s) => ({ ...s, nft: s.nft?.filter((t) => t.id !== id) }));
  }, []);
  return { state, refresh, importHistory, addEntry, removeEntry, addNft, editNft, removeNft };
}
