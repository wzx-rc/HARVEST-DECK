import { useMemo } from "react";
import { Engine, dailyRates } from "../../core/engine";
import { UNPRICED_SHRINES, shrineIdeas, shrineRuns, type ShrineIdea, type ShrineRun } from "../../core/shrines";
import type { AppState } from "../../shared/types";
import { ItemImage } from "../ItemImage";
import { fmt, nf } from "../format";

const fl = (v: number) => (Math.abs(v) >= 100 ? nf(v) : fmt(v)) + " FL";
const signed = (v: number) => (v < 0 ? "−" : "+") + fl(Math.abs(v));
const usd = (v: number) => (v < 0 ? "−" : "") + (Math.abs(v) >= 100 ? nf(Math.abs(v)) : fmt(Math.abs(v))) + " $";
const day = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
function left(ms: number) {
  if (ms <= 0) return "terminé";
  const d = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000);
  return d ? `${d} j ${h} h restants` : `${h} h restants`;
}

/** "Shrines": what each placed pet shrine brings over its whole life, its weekly recipes taken off. */
export function ShrinesView({ state }: { state: AppState }) {
  const farm = state.farm!, market = state.market!;
  const rate = market.flowerUsd;
  const now = state.fetchedAt ? Date.parse(state.fetchedAt) : Date.now();
  const { runs, ideas } = useMemo(() => {
    const { rates } = dailyRates(state.snapshots);
    const report = new Engine(farm, rates, market).report();
    return { runs: shrineRuns(farm, report, market, now, rates), ideas: shrineIdeas(farm, report, market, now, rates) };
  }, [farm, market, state.snapshots, now]);
  const sum = (f: (r: ShrineRun) => number) => runs.reduce((a, r) => a + f(r), 0);
  const active = runs.filter((r) => r.active);

  const running = new Set(active.map((r) => r.name));
  const good = ideas.filter((i) => i.netWeek > 0.5), weak = ideas.filter((i) => i.netWeek <= 0.5);
  const unpriced = Object.entries(UNPRICED_SHRINES).filter(([n]) => !running.has(n));

  return (
    <>
      <section className="card" aria-labelledby="h-ideas">
        <h2 id="h-ideas">À activer</h2>
        <p className="hint">
          Les shrines qui ne tournent pas en ce moment, chiffrés sur une semaine à ton rythme actuel, recette de la semaine déduite au prix du marché.
        </p>
        {good.length ? (
          <ul className="moves">{good.map((i) => <IdeaRow key={i.name} i={i} rate={rate} />)}</ul>
        ) : <p className="empty">Aucun shrine inactif ne serait rentable en ce moment.</p>}
        {weak.length ? (
          <p className="foot">Pas rentables pour toi : {weak.map((i) => `${i.name} (${signed(i.netWeek)} par semaine)`).join(", ")}.</p>
        ) : null}
        {unpriced.length ? (
          <p className="foot">Non chiffrés, à juger toi-même : {unpriced.map(([n, e]) => `${n} (${e.charAt(0).toLowerCase() + e.slice(1)})`).join(", ")}.</p>
        ) : null}
      </section>

      <div className="kpis">
        <div className="kpi"><div className="l">Bilan sur leur durée</div>
          <div className={"v " + (sum((r) => r.netTotal) >= 0 ? "gold" : "neg")}>{signed(sum((r) => r.netTotal))}<Usd v={sum((r) => r.netTotal) * rate} /></div>
          <div className="d dim">{runs.length} shrine{runs.length > 1 ? "s" : ""}, recettes déduites</div></div>
        <div className="kpi"><div className="l">Déjà gagné</div>
          <div className={"v " + (sum((r) => r.netSoFar) >= 0 ? "pos" : "neg")}>{signed(sum((r) => r.netSoFar))}<Usd v={sum((r) => r.netSoFar) * rate} /></div>
          <div className="d dim">Depuis leur pose, toutes les recettes payées</div></div>
        <div className="kpi"><div className="l">Par jour en ce moment</div>
          <div className="v pos">{signed(sum((r) => (r.active ? r.perDay : 0)))}<Usd v={sum((r) => (r.active ? r.perDay : 0)) * rate} /></div>
          <div className="d dim">{active.length} actif{active.length > 1 ? "s" : ""}, si tu récoltes dès que c'est prêt</div></div>
      </div>

      {runs.length === 0 ? <section className="card"><p className="empty">Aucun shrine posé sur la ferme.</p></section> : (
        <div className="shrines">
          {runs.map((r) => <ShrineCard key={r.name + r.start} r={r} rate={rate} now={now} />)}
        </div>
      )}

      <section className="card">
        <h2>Comment c'est calculé</h2>
        <p className="hint">
          Chaque shrine accélère une production : avec 1,35× de vitesse, un quart de ce que rapporte cette production (1 − 1/1,35) lui revient,
          tant que tu récoltes dès que c'est prêt. Le gain vient du revenu net mesuré de ta ferme (coûts déduits : graines, outils, nourriture).
          Un shrine dure 7 jours et chaque semaine en plus coûte la même recette, comptée au prix du marché d'aujourd'hui.
        </p>
      </section>
    </>
  );
}

function IdeaRow({ i, rate }: { i: ShrineIdea; rate: number }) {
  return (
    <li className="move deal">
      <span className="chip"><ItemImage name={i.name} fallback="lightning" size={26} /></span>
      <span className="t">
        <b>{i.name}</b>
        <span title={i.effect}>{i.parts.map((p) => `${p.label.replace(/ \(.*\)$/, "")} ${signed(p.perDay)}/j`).join(" · ")} · recette {fl(i.recipeCost)}/sem.</span>
      </span>
      <span className="g">
        <b className="pos">{signed(i.netWeek)}<small> /sem.</small></b>
        <span>{usd(i.netWeek * rate)} par semaine</span>
      </span>
    </li>
  );
}

const Usd = ({ v }: { v: number }) => <>{" "}<small className="usd">{"/ " + usd(v)}</small></>;

function ShrineCard({ r, rate, now }: { r: ShrineRun; rate: number; now: number }) {
  const good = r.netTotal >= 0;
  const done = Math.min(1, r.elapsed / r.days);
  return (
    <section className={"card shrine" + (r.active ? "" : " ended")}>
      <header>
        <ItemImage name={r.name} fallback="lightning" size={40} />
        <div className="t">
          <h2>{r.name}</h2>
          <span className="dim small">{r.effect}</span>
        </div>
        <span className={"badge " + (good ? "ok" : "bad")}>{good ? "Rentable" : "À perte"}</span>
      </header>
      <div className="shrine-time">
        <div className="bar" aria-hidden="true"><i style={{ width: `${done * 100}%` }} /></div>
        <span>Du {day(r.start)} au {day(r.end)} · {r.weeks} semaine{r.weeks > 1 ? "s" : ""} payée{r.weeks > 1 ? "s" : ""} · {left(r.end - now)}</span>
      </div>
      <dl className="shrine-rows">
        {r.parts.map((p) => (
          <div key={p.label}><dt>{p.label}</dt><dd className={p.perDay >= 0 ? "pos" : "neg"}>{signed(p.perDay)}<span className="dim"> / jour</span></dd></div>
        ))}
        <div><dt>Recettes ({r.weeks} × {fl(r.recipeCost)})</dt><dd className="neg">{signed(-r.cost)}</dd></div>
      </dl>
      <div className="shrine-net">
        <div><span className="dim small">Sur toute sa durée ({nf(r.days)} j)</span>
          <b className={good ? "gold" : "neg"}>{signed(r.netTotal)}</b><small className="usd">{usd(r.netTotal * rate)}</small></div>
        <div><span className="dim small">Déjà gagné</span>
          <b className={r.netSoFar >= 0 ? "pos" : "neg"}>{signed(r.netSoFar)}</b><small className="usd">{usd(r.netSoFar * rate)}</small></div>
        <div><span className="dim small">Rentabilisé après</span>
          <b>{r.perDay > 0 ? `${fmt(r.recipeCost / r.perDay, 1)} j` : "jamais"}</b><small className="usd">par semaine payée</small></div>
      </div>
    </section>
  );
}
