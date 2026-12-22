import { useMemo } from "react";
import { farmRates } from "../../core/catchup";
import { Engine, dailyRates } from "../../core/engine";
import { shrineIdeas, shrineRuns, type ShrineIdea, type ShrineRun } from "../../core/shrines";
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
  const { runs, ideas, days } = useMemo(() => {
    const { rates, days } = farmRates(state.snapshots, farm);
    const report = new Engine(farm, rates, market).report();
    return { runs: shrineRuns(farm, report, market, now, rates), ideas: shrineIdeas(farm, report, market, now, rates), days };
  }, [farm, market, state.snapshots, now]);
  const sum = (f: (r: ShrineRun) => number) => runs.reduce((a, r) => a + f(r), 0);
  const active = runs.filter((r) => r.active);

  const good = ideas.filter((i) => i.netWeek > 0.5);

  return (
    <>
      <section className="card" aria-labelledby="h-ideas">
        <h2 id="h-ideas">À activer</h2>
        <p className="hint">
          Les shrines qui ne tournent pas en ce moment, chiffrés sur une semaine à ton rythme actuel, recette de la semaine déduite au prix du marché.
        </p>
        {good.length ? (
          <ul className="moves">{good.map((i) => <IdeaRow key={i.name} i={i} rate={rate} />)}</ul>
        ) : <p className="empty">Aucun shrine inactif ne serait rentable en ce moment, recettes déduites.</p>}
        {good.map((i) => <IdeaHow key={i.name + "-how"} i={i} days={days} />)}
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
          Un shrine dure 7 jours (Legendary 24 h, Obsidian 14 jours, Trading 30 jours) et chaque prolongation coûte la même recette, comptée au prix du marché d'aujourd'hui.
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
        <span title={i.effect}>{i.parts.map((p) => `${p.label.replace(/ \(.*\)$/, "")} ${signed(p.perDay)}/j`).join(" · ")} · recette {fl(i.recipeCost)} {i.perWeek > 1 ? `toutes les ${nf(i.period / 3_600_000)} h` : `pour ${nf(i.period / 86_400_000)} j`}</span>
      </span>
      <span className="g">
        <b className="pos">{signed(i.netWeek)}<small> /sem.</small></b>
        <span>{usd(i.netWeek * rate)} par semaine</span>
      </span>
    </li>
  );
}

/** "semaine", "jour"… for one recipe's duration. */
function periodName(ms: number, n: number) {
  const d = Math.round(ms / 86_400_000);
  const w = d === 1 ? "jour" : d === 7 ? "semaine" : `période${d ? ` de ${d} j` : ""}`;
  return n > 1 ? w.replace(/^(jour|semaine|période)/, "$1s") : w;
}

const n1 = (v: number) => (v >= 100 ? nf(v) : fmt(v, 1));
const price3 = (v: number) => fmt(v, v < 0.1 ? 4 : 2);

/** How a shrine idea reaches its weekly figure: each line's actions × units × price, the recipe, and the conditions. */
function IdeaHow({ i, days }: { i: ShrineIdea; days: number }) {
  const week = i.perDay * 7;
  const rows = i.parts.flatMap((p) => p.how ?? []);
  const mults = rows.filter((h) => h.per > 1).map((h) => `${h.what.toLowerCase()} ×${nf(h.per)}`);
  const pace = i.parts.filter((p) => p.how?.length).map((p) => `${nf(p.how!.reduce((a, h) => a + h.actions, 0))} ${p.how![0].unit} par jour (${p.label.toLowerCase()})`);
  return (
    <div className="how">
      <h3 className="sub">Comment on arrive à {signed(i.netWeek)} par semaine avec le {i.name}</h3>
      <div className="how-tiles">
        {i.parts.map((p) => (
          <div className="how-tile" key={p.label}>
            <div className="how-head"><b>{p.label}</b><span className="pos">{signed(p.perDay)}<small> /jour</small></span></div>
            {p.how?.length ? (
              <table>
                <thead><tr><th /><th className="num">par jour</th><th className="num">{p.how.some((h) => h.per > 1) ? "taille" : ""}</th><th className="num">prix</th><th className="num">FL/j</th></tr></thead>
                <tbody>
                  {p.how.map((h) => (
                    <tr key={h.what}>
                      <td>{h.what}</td>
                      <td className="num">{n1(h.actions)} {h.unit}/j</td>
                      <td className="num dim">{h.per > 1 ? `× ${nf(h.per)}` : ""}</td>
                      <td className="num dim">× {price3(h.price)} FL</td>
                      <td className="num"><b>{fmt(h.actions * h.per * h.price)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        ))}
      </div>
      <div className="how-sum" role="img" aria-label={`Gain ${fl(week)} moins recette ${fl(i.recipeCost)}`}>
        <div><span className="dim small">Gain sur 7 jours</span><b className="pos">{signed(week)}</b><span className="dim small">{signed(i.perDay)} × 7 jours</span></div>
        <span className="op">−</span>
        <div><span className="dim small">Recettes de la semaine</span><b className="neg">{fl(i.recipeCost * i.perWeek)}</b>
          <span className="dim small">{i.perWeek !== 1 ? `${fmt(i.perWeek, i.perWeek < 1 ? 2 : 0)} × ` : ""}{i.recipe.map((r) => `${r.qty} ${r.item} (${fmt(r.qty * r.price)})`).join(" + ")}</span></div>
        <span className="op">=</span>
        <div><span className="dim small">Bénéfice net</span><b className="gold">{signed(i.netWeek)}</b><span className="dim small">par semaine</span></div>
      </div>
      <ul className="how-cond">
        <li><b>Shrine actif toute la semaine</b> : une recette le fait tourner {i.perWeek > 1 ? `${nf(i.period / 3_600_000)} h, donc ${nf(i.perWeek)} recettes par semaine` : `${nf(i.period / 86_400_000)} jours`}.</li>
        {pace.length ? <li><b>Ton rythme moyen des {nf(days)} derniers jours</b> : {pace.join(", ")}. Si tu joues moins, le gain baisse d'autant.</li> : null}
        <li><b>+1 par action</b> : chaque parcelle récoltée, chaque fruit cueilli, chaque coupe et chaque minage donne 1 de plus{mults.length ? `, multiplié par la taille du nœud (${mults.join(", ")})` : ""}.</li>
        <li><b>Vendre le surplus</b> (ou t'en servir à la place d'un achat) : le gain n'existe que si ces ressources en plus partent au prix du marché d'aujourd'hui. Laissées en stock, elles ne rapportent rien. Taxe de vente du marché non déduite.</li>
        <li><b>Pas compté</b> : +1 fleur par récolte et cuisine 2× plus rapide. C'est du bonus en plus.</li>
      </ul>
    </div>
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
        <span>Du {day(r.start)} au {day(r.end)} · {r.weeks} {periodName(r.period, r.weeks)} payé{/jour/.test(periodName(r.period, 1)) ? "" : "e"}{r.weeks > 1 ? "s" : ""} · {left(r.end - now)}</span>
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
          <b>{r.perDay > 0 ? `${fmt(r.recipeCost / r.perDay, 1)} j` : "jamais"}</b><small className="usd">par recette payée</small></div>
      </div>
    </section>
  );
}
