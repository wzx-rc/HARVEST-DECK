import { useEffect, useMemo } from "react";
import { DeliveriesView } from "./components/DeliveriesView";
import { FarmValueView } from "./components/FarmValueView";
import { ProcsView } from "./components/ProcsView";
import { TimersView } from "./components/TimersView";
import { PricesView } from "./components/PricesView";
import { XpView } from "./components/XpView";
import { InfernoView } from "./components/InfernoView";
import { GrowthCurve } from "./components/GrowthCurve";
import { LedgerView } from "./components/LedgerView";
import { MarketView } from "./components/MarketView";
import { NftActivityView } from "./components/NftActivityView";
import { YakamonView } from "./components/YakamonView";
import { GoalCard, simStep } from "./components/GoalCard";
import { riceGoal } from "../core/combo";
import { farmRates } from "../core/catchup";
import { Kpis } from "./components/Kpis";
import { MineralsCard } from "./components/MineralsCard";
import { PaybackCard } from "./components/PaybackCard";
import { PhoneNav, Rail, viewLabel, type View } from "./components/Rail";
import { RevenueCard } from "./components/RevenueCard";
import { GlobalView } from "./components/GlobalView";
import { SalesCard } from "./components/SalesCard";
import { resourceSales } from "../core/ledger";
import { SkillsView } from "./components/SkillsView";
import { ShrinesView } from "./components/ShrinesView";
import { SettingsView } from "./components/SettingsView";
import { Shortcuts } from "./components/Shortcuts";
import { Simulator } from "./components/Simulator";
import { TitleBar } from "./components/TitleBar";
import { TopBar } from "./components/TopBar";
import { buildModel, useScenario, type Model } from "./model";
import { bridge, isPhone, useAppState } from "./useAppState";
import type { AppState } from "../shared/types";
import { usePersisted } from "./usePersisted";

export function App() {
  const { state, refresh, importHistory, addEntry, removeEntry, addNft, editNft, removeNft } = useAppState();
  const [view, setView] = usePersisted<View>("view", () => (location.hash.slice(1) as View) || "revenue");
  useEffect(() => {
    const onHash = () => { if (location.hash.length > 1) setView(location.hash.slice(1) as View); };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // A new tab starts at its top.
  useEffect(() => { document.querySelector(".main")?.scrollTo(0, 0); }, [view]);
  const ready = !!(state.farm && state.market);
  const busy = state.status === "loading";
  const current: View = state.status === "needs-setup" ? "settings" : view;

  return (
    <div className="page">
      <TitleBar />
      <div className="app">
        <Rail view={current} onView={setView} />
        <main className="main">
          <TopBar title={viewLabel(current)} username={state.username} farmId={state.farmId} flowerUsd={state.market?.flowerUsd}
            demo={state.mode === "demo"} busy={busy} fetchedAt={state.fetchedAt} onRefresh={() => refresh(true)} />
          <Banner state={state} onRetry={() => refresh(true)} onImport={importHistory} />
          {current === "settings" ? <SettingsView state={state} onImport={importHistory} />
            : current === "global" ? <GlobalView />
            : current === "yakamon" ? <YakamonView />
            : !ready ? null
            : current === "prices" ? <PricesView state={state} />
            : current === "timers" ? <TimersView state={state} />
            : current === "value" ? <FarmValueView state={state} />
            : current === "procs" ? <ProcsView state={state} />
            : current === "market" ? <MarketView state={state} />
            : current === "deliveries" ? <DeliveriesView state={state} />
            : current === "skills" ? <SkillsView state={state} />
            : current === "xp" ? <XpView state={state} />
            : current === "inferno" ? <InfernoView state={state} />
            : current === "shrines" ? <ShrinesView state={state} />
            : current === "ledger" ? <LedgerView state={state} onAdd={addEntry} onRemove={removeEntry} />
            : current === "nft" ? <NftActivityView state={state} onAdd={addNft} onEdit={editNft} onRemove={removeNft} />
            : <Dashboard state={state} />}
          {current !== "settings" && current !== "yakamon" && current !== "global" && !ready ? (
            <p className="skeleton">{busy || state.status === "idle" ? "Lecture de la ferme…" : "Rien à afficher pour l'instant."}</p>
          ) : null}
        </main>
      </div>
      {isPhone() ? <PhoneNav view={current} onView={setView} /> : null}
    </div>
  );
}

function Banner({ state, onRetry, onImport }: { state: AppState; onRetry: () => void; onImport: () => void }) {
  if (state.status === "needs-setup") {
    return <div className="banner"><p>Bienvenue. Colle ta clé API Community et ton numéro de ferme pour commencer.</p></div>;
  }
  if (state.error) {
    return <div className="banner err" role="alert"><p>{state.error}</p><button className="btn" onClick={onRetry}>Réessayer</button></div>;
  }
  if (state.importing) {
    return <div className="banner" role="status"><p>Lecture des sauvegardes du jeu pour remplir les 7 derniers jours. Les chiffres se mettront à jour à la fin.</p></div>;
  }
  const s = state.snapshots;
  // The phone gets its history from the GitHub readings and the PC, not from the game's 800 MB dumps.
  if (isPhone()) return null;
  if (state.status === "ready" && (s.length < 2 || s[s.length - 1].at - s[0].at < 3_600_000)) {
    return (
      <div className="banner"><p>Pas encore assez d'historique pour calculer une moyenne. L'app peut le remplir avec les sauvegardes du jeu.</p>
        <button className="btn primary" onClick={onImport}>Remplir l'historique</button></div>
    );
  }
  return null;
}

function Dashboard({ state }: { state: AppState }) {
  const farm = state.farm!, market = state.market!, snaps = state.snapshots;
  const [cash, setCash] = usePersisted<boolean>("cashView", false);
  const model = useMemo<Model>(() => buildModel(farm, snaps, market, cash), [farm, snaps, market, cash]);
  const [on, setOn] = usePersisted<Set<string>>("simulator", () => new Set<string>());
  const toggle = (id: string) => setOn((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const sc = useScenario(farm, snaps, market, model, on, cash);
  const baseTotal = model.base.net * model.usd;
  const goal = useMemo(() => riceGoal(farm, farmRates(snaps, farm).rates, market), [farm, snaps, market]);
  const [goalOn, setGoalOn] = usePersisted<boolean>("goal.sim", false);
  const [goalHarvests, setGoalHarvests] = usePersisted<number>("goal.harvests", 4);
  const sales = useMemo(() => resourceSales(state.ledger, state.fetchedAt ? Date.parse(state.fetchedAt) : Date.now()), [state.ledger, state.fetchedAt]);
  const goalUsd = goalOn ? simStep(goal, goalHarvests).perDay * model.usd : 0;

  return (
    <>
      <Kpis total={sc.total + goalUsd} base={baseTotal} goal={goalUsd} rate={model.usd} sales={sales} />
      <GoalCard state={state} goal={goal} sim={{ on: goalOn, setOn: setGoalOn, harvests: goalHarvests, setHarvests: setGoalHarvests }} />
      <div className="grid">
        <RevenueCard boosted={model.boosted} values={sc.cat} baseValues={model.baseCat} total={sc.total} base={baseTotal}
          scale={Math.max(model.ceiling, sc.total, 0.01)} days={model.days} subtitles={model.subtitles} cash={cash} setCash={setCash} rate={model.usd} />
        <Simulator results={model.results} on={on} toggle={toggle} rate={model.usd} />
      </div>
      <SalesCard ledger={state.ledger} now={state.fetchedAt ? Date.parse(state.fetchedAt) : Date.now()} rate={model.usd} />
      <GrowthCurve base={baseTotal} total={sc.total} cost={sc.cost} />
      <div className="row3">
        <MineralsCard lines={model.base.categories.minerals.lines} rate={model.usd} />
        <PaybackCard results={model.results} />
        <Shortcuts fetchedAt={state.fetchedAt} />
      </div>
    </>
  );
}
