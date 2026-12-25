import { useMemo } from "react";
import { farmRates } from "../../core/catchup";
import { riceGoal, type RiceGoal } from "../../core/combo";
import type { AppState } from "../../shared/types";
import { ItemImage } from "../ItemImage";
import { MONTH, nf, usd } from "../format";

const dec = (v: number) => v.toFixed(1).replace(".", ",");
const dec2 = (v: number) => v.toFixed(2).replace(".", ",").replace("-", "−");

/**
 * "Objectif": the NFT combo Wzx is saving for (Turbo Sprout + Pharaoh Gnome, greenhouse full
 * of rice). Detailed on the Dashboard: numbered steps with price, gain and progress, gain by
 * harvests per day, what to add next, the skill to keep for later and boosts to use now.
 * `compact` is the short note at the top of the Marketplace.
 */
export interface GoalSim { on: boolean; setOn: (v: boolean) => void; harvests: number; setHarvests: (n: number) => void }

/** The pace step the simulation adds: the one picked, else as soon as ready. */
export const simStep = (g: RiceGoal, harvests: number) => g.steps.find((s) => Math.abs(s.harvests - harvests) < 1e-6) ?? g.steps[g.steps.length - 1];

export function GoalCard({ state, compact = false, goal, sim }: { state: AppState; compact?: boolean; goal?: RiceGoal; sim?: GoalSim }) {
  const farm = state.farm!, market = state.market!, rate = market.flowerUsd;
  const own = useMemo(() => (goal ? null : riceGoal(farm, farmRates(state.snapshots, farm).rates, market)), [goal, farm, market, state.snapshots]);
  const g = goal ?? own!;
  const picked = sim ? simStep(g, sim.harvests) : null;
  const month = (perDay: number) => usd(perDay * MONTH * rate);
  const four = g.steps.find((s) => s.harvests === 4);
  const best = g.steps[g.steps.length - 1];
  const pct = (price: number) => (price > 0 ? Math.min(100, (g.balance / price) * 100) : 100);

  if (compact) {
    return (
      <section className="card objective compact" aria-labelledby="h-goal">
        <div className="goal-head">
          <h2 id="h-goal">Objectif à acheter</h2>
          <span className="goal-items">{g.items.map((i) => <ItemImage key={i.name} name={i.name} fallback="rice" size={24} />)}</span>
          <strong>{g.items.map((i) => i.name).join(" + ")}</strong>
          <span className="dim">full riz · {nf(g.total)} FL ({usd(g.total * rate)})</span>
          <span className="goal-gain">{four ? <>+{month(four.perDay)}/mois à 4 récoltes par jour · </> : null}+{month(best.perDay)} dès que c'est prêt</span>
        </div>
        <Progress pct={pct(g.total)} label={`${nf(g.balance)} FL sur ${nf(g.total)} FL`} />
        <p className="hint">Détail, ajouts et skills dans le Dashboard.</p>
      </section>
    );
  }

  let cumul = 0;
  return (
    <section className="card objective" aria-labelledby="h-goal">
      <div className="goal-title">
        <h2 id="h-goal">Objectif : combo full riz</h2>
        <span className="goal-gain large">+{month(best.perDay)}<small>/mois</small></span>
        {sim ? (
          <button className="mini-sw" role="switch" aria-checked={sim.on} onClick={() => sim.setOn(!sim.on)}
            title="Ajoute fictivement le gain du combo aux totaux par jour, mois et an en haut de la page. Choisis le rythme dans la liste ci-dessous.">
            <span className="sw" aria-hidden="true" />Ajouter au revenu
          </button>
        ) : null}
      </div>
      <p className="hint">Turbo Sprout fait pousser la serre 2× plus vite, Pharaoh Gnome ajoute +2 riz par récolte. Tes FL sur la ferme : {nf(g.balance)} FL.</p>

      <ol className="goal-path">
        {g.items.map((i, n) => {
          cumul += i.owned ? 0 : i.price;
          return (
            <li key={i.name} className={i.owned ? "done" : undefined}>
              <span className="goal-n">{n + 1}</span>
              <ItemImage name={i.name} fallback="rice" size={34} />
              <span className="goal-what"><strong>{i.name}</strong><span className="dim">{n === 0 ? "à acheter en premier" : "avec Turbo, c'est le combo"}</span></span>
              <span className="goal-price" title={i.offer ? "Cible : la meilleure offre d'achat en cours. En dessous : le prix de vente le plus bas." : undefined}>
                {i.owned ? "déjà à toi" : <>{nf(i.price)} FL{i.offer ? <small className="dim"> offre max</small> : null}</>}
                <span className="dim">{i.owned ? "" : i.offer ? `${usd(i.price * rate)} · en vente ${nf(i.floor)} FL` : usd(i.price * rate)}</span>
              </span>
              {i.owned ? null : <Progress pct={pct(cumul)} label={cumul > i.price ? `${Math.round(pct(cumul))} % des deux (${nf(cumul)} FL) · seul : ${Math.round(pct(i.price))} %` : `${Math.round(pct(cumul))} %`} />}
            </li>
          );
        })}
      </ol>

      <div className="goal-steps">
        <div className="goal-steps-h">Gain du combo selon tes passages à la serre{sim ? " · clique un rythme pour l'ajouter au revenu" : ""}</div>
        {g.steps.map((s) => (
          <div key={s.label} className={`goal-step${s === best ? " best" : ""}${sim ? " pick" : ""}${sim?.on && s === picked ? " on" : ""}`}
            {...(sim ? { role: "button", tabIndex: 0, "aria-pressed": sim.on && s === picked, onClick: () => { sim.setHarvests(s.harvests); sim.setOn(true); },
              onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sim.setHarvests(s.harvests); sim.setOn(true); } } } : {})}>
            <span>{s.label}{s === best ? ` (~${dec(s.harvests)}/jour)` : ""}</span>
            <div className="goal-bar"><span style={{ width: `${Math.max(0, (s.perDay / best.perDay) * 100)}%` }} /></div>
            <strong>{s.perDay > 0 ? <>+{month(s.perDay)}<small>/mois</small></> : "0 $"}</strong>
            <span className="dim">{s.perDay > 0 ? `remboursé en ${payback(g.total / s.perDay)}` : "ne rapporte rien"}</span>
          </div>
        ))}
        <p className="hint">Aujourd'hui tu fais {dec(g.now)} récoltes par pot et par jour. Sans passer plus souvent, Turbo Sprout ne rapporte rien.</p>
      </div>

      <div className="goal-more">
        {g.bonus.length ? (
          <div className="goal-box">
            <h3>Ensuite, pour aller plus loin</h3>
            <ul>
              {g.bonus.map((b, n) => (
                <li key={b.name}>
                  <span className="goal-n small">{g.items.length + n + 1}</span>
                  <ItemImage name={b.name} fallback={b.wearable ? "nft" : "rice"} size={24} />
                  <span className="goal-what"><strong>{b.name}</strong><span className="dim">{nf(b.price)} FL · remboursé en {payback(b.price / b.perDay)}</span></span>
                  <strong className="pos">+{month(b.perDay)}<small>/mois</small></strong>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {g.rocket ? (
          <div className="goal-box">
            <h3>Prochain skill : Rice Rocket</h3>
            <ul><li>
              <span className="goal-what"><strong>Rice Rocket {g.rocket.from} → 3</strong><span className="dim">{g.rocket.points} points + {g.rocket.shards} éclats · riz 0,8× plus rapide · seulement en récoltant dès que c'est prêt</span></span>
              <strong className="pos">+{month(g.rocket.perDay)}<small>/mois</small></strong>
            </li></ul>
            <p className="hint">À prendre avec tes prochains points, en même temps que le Turbo Sprout (sans lui : +{month(g.rocket.alone)}/mois seulement).</p>
          </div>
        ) : null}
        {g.stock.length ? (
          <div className="goal-box">
            <h3>Engrais de serre</h3>
            <ul>
              {g.stock.map((f) => {
                const net = f.gain - f.cost, ok = net > 0.005;
                return (
                  <li key={f.name} className="fert">
                    <ItemImage name={f.name} fallback="rice" size={24} />
                    <span className="goal-what">
                      <strong>{f.qty ? `${f.qty} ${f.name} en stock` : f.name}</strong>
                      <span className="dim">{f.effect}</span>
                      <span className="dim">À produire : {f.recipe} ≈ {dec2(f.cost)} FL · rapporte {dec2(f.gain)} FL</span>
                      <span className={ok ? "pos" : "neg"}>{ok ? `Rentable à produire : +${dec2(net)} FL par pot` : `Pas rentable à produire : ${dec2(net)} FL par pot`}{ok && f.name === "Greenhouse Glow" ? ", si tu replantes dès que c'est prêt" : ""}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="hint">Un engrais par pot et par récolte. Ceux en stock sont déjà payés : utilise-les.</p>
          </div>
        ) : null}
        {g.treats.length ? (
          <div className="goal-box">
            <h3>Friandises d'animaux</h3>
            <ul>
              {g.treats.map((t) => {
                const net = t.gain - t.cost, ok = net > 0.005;
                return (
                  <li key={t.name} className="fert">
                    <ItemImage name={t.name} fallback="sheep" size={24} />
                    <span className="goal-what">
                      <strong>{t.qty ? `${t.qty} ${t.name} en stock` : t.name}</strong>
                      <span className="dim">{t.effect}</span>
                      <span className="dim">À produire : {t.recipe} ≈ {dec2(t.cost)} FL · rapporte {dec2(t.gain)} FL {t.on}</span>
                      <span className={ok ? "pos" : "neg"}>{ok ? `Rentable à produire : +${dec2(net)} FL par animal` : `Pas rentable à produire : ${dec2(net)} FL par animal`}</span>
                      <span className={t.gain > 0.005 ? "dim" : "neg"}>{t.gain > 0.005 ? (t.qty ? "Celles en stock : à appliquer" : "") : `À appliquer : inutile, ${t.on}`}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="hint">Une par animal, au Spice Rack. Calcul sur l'animal où elle rapporte le plus, à tes prix du jour.</p>
          </div>
        ) : null}
      </div>
      <p className="hint">Gains par mois calculés sur ta ferme, à tes prix du jour et à ton rythme moyen. Les ajouts supposent le combo en place et des récoltes dès que c'est prêt.</p>
    </section>
  );
}

function Progress({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="goal-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <div className="goal-bar"><span style={{ width: `${pct}%` }} /></div>
      <span className="dim">{label}</span>
    </div>
  );
}

function payback(days: number) {
  const months = days / MONTH;
  if (months < 1) return `${Math.ceil(days)} jours`;
  if (months < 24) return `${Math.round(months)} mois`;
  const y = Math.floor(months / 12), m = Math.round(months - y * 12);
  return `${y} ans${m ? ` ${m} mois` : ""}`;
}
