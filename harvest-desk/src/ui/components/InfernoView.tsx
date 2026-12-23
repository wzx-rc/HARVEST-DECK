import { useMemo } from "react";
import { farmRates } from "../../core/catchup";
import { OBSIDIAN_PER_SUNSTONE, inferno } from "../../core/inferno";
import type { AppState } from "../../shared/types";
import { ItemImage } from "../ItemImage";
import { MONTH, fmt, nf, usd } from "../format";

const fl = (v: number) => `${Math.abs(v) >= 100 ? nf(v) : fmt(v, Math.abs(v) < 1 ? 2 : 1)} FL`;
const left = (ms: number) => {
  if (ms <= 0) return "terminé";
  const d = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000);
  return d ? `${d} j ${h} h` : `${h} h`;
};

/**
 * "Inferno": Sunstones and Obsidian in stock, the shrines running, and where they pay the most:
 * new nodes (Buy, for Sunstones) or merged nodes (Upgrade, Obsidian + coins).
 */
export function InfernoView({ state }: { state: AppState }) {
  const farm = state.farm!, market = state.market!;
  const rate = market.flowerUsd;
  const now = state.fetchedAt ? Date.parse(state.fetchedAt) : Date.now();
  const x = useMemo(() => inferno(farm, farmRates(state.snapshots, farm).rates, market, now), [farm, market, state.snapshots, now]);
  const month = (perDay: number) => usd(perDay * MONTH * rate);

  const priced = x.buys.filter((b) => b.perSunstone !== undefined && b.perDay! > 0);
  const top = priced.slice(0, 3);
  const best = top[0];
  const spare = Math.max(0, x.obsidianPerDay * 7 - 1);
  const ssWeek = spare / OBSIDIAN_PER_SUNSTONE;
  const missing = best ? Math.max(0, best.price - x.sunstones) : 0;
  const bestUp = x.upgrades.find((u) => u.have >= 4);

  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <div className="l">Sunstones</div>
          <div className="v">{nf(x.sunstones)}</div>
          <div className="d dim">{OBSIDIAN_PER_SUNSTONE} Obsidian = 1 Sunstone à l'échange</div>
        </div>
        <div className="kpi">
          <div className="l">Obsidian en stock</div>
          <div className="v">{fmt(x.obsidian, 2)}</div>
          <div className="d dim">{fmt(x.obsidianPerDay, 1)} par jour · vente {fl(x.obsidianPrice)} (1 par semaine) · fabrication {fl(x.obsidianCost)}</div>
        </div>
        <div className="kpi">
          <div className="l">Shrines actives</div>
          <div className="v">{x.shrines.length}</div>
          <div className="d dim">{x.shrines.length ? `prochaine fin dans ${left(Math.min(...x.shrines.map((s) => s.end)) - now)}` : "aucune"}</div>
        </div>
      </div>

      {best ? (
        <div className="banner next-skill">
          <p>
            <b>À prioriser : Buy {best.fr}</b> ({best.price} Sunstones, +{month(best.perDay!)}/mois){missing ? `, il te manque ${missing} Sunstones, soit ${missing * OBSIDIAN_PER_SUNSTONE} Obsidian à échanger (≈ ${fmt((missing * OBSIDIAN_PER_SUNSTONE) / Math.max(spare / 7, 0.01), 0)} jours de Lava Pits)` : ", tu peux l'acheter maintenant"}.
            {" "}Ton Obsidian : vends-en 1 par semaine ({fl(x.obsidianPrice)}), échange le reste en Sunstones (~{fmt(ssWeek, 1)} par semaine).
            {bestUp ? ` Upgrade le plus rentable : ${bestUp.fr} (${bestUp.obsidian} Obsidian + ${nf(bestUp.coins)} coins, +${month(bestUp.perDay)}/mois), le meilleur usage par Obsidian.` : ""}
          </p>
        </div>
      ) : null}

      <section className="card" aria-labelledby="h-buy">
        <h2 id="h-buy">Buy : les nœuds qui rapportent le plus par Sunstone</h2>
        <p className="hint">Gain d'un nœud de plus = revenu net moyen d'un nœud de ce type aujourd'hui (outils et nourriture déduits). Le prix monte à chaque achat.</p>
        <ul className="sources xp-list">
          {x.buys.map((b, i) => (
            <li key={b.name}>
              {top.includes(b) ? <span className="goal-n small">{i + 1}</span> : <span className="goal-n-gap" />}
              <ItemImage name={b.name} fallback="pick" size={26} />
              <span className="t"><b>{b.fr}</b> <span className="dim">{b.price} Sunstones ({b.price * OBSIDIAN_PER_SUNSTONE} Obsidian){b.affordable ? " · achetable maintenant" : ""}{b.note ? ` · ${b.note}` : ""}</span></span>
              <span className="n">{b.perDay === undefined ? <span className="dim">non chiffré</span>
                : <><b className={b.perDay > 0 ? "pos" : "neg"}>{b.perDay > 0 ? "+" : "−"}{month(Math.abs(b.perDay))}/mois</b> <span className="dim">· {fl(b.perDay)}/jour</span></>}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card" aria-labelledby="h-up">
        <h2 id="h-up">Upgrade : fusionner 4 nœuds en 1</h2>
        <p className="hint">
          4 nœuds deviennent 1 nœud ×4 (même repousse) avec un bonus à chaque récolte : +0,5 au niveau 2, +2,5 au niveau 3 (soit +0,5 de plus que 4 nœuds niveau 2), et 3 places libérées.
          Coût : Obsidian au prix de fabrication + coins au taux de la banque. Classés par temps de remboursement.
        </p>
        <ul className="sources xp-list">
          {x.upgrades.map((u) => (
            <li key={u.name}>
              <ItemImage name={u.name} fallback="pick" size={26} />
              <span className="t"><b>{u.fr}</b> <span className="dim">4 {u.from} ({u.have} posés) · {u.obsidian} Obsidian · {nf(u.coins)} coins · +{fmt(u.bonus, 1)} par récolte, ~{fmt(u.harvests, 1)} récoltes/jour</span></span>
              <span className="n"><b className="pos">+{month(u.perDay)}/mois</b> <span className="dim">· {fl(u.cost)} · remboursé en {u.payback < 3650 ? `${fmt(u.payback / 30.4, 0)} mois` : "plus de 10 ans"} ·</span> <span className={u.ready ? "pos" : "dim"}>{u.ready ? "faisable" : u.have < 4 ? "pas assez de nœuds" : x.obsidian < u.obsidian ? "Obsidian manquante" : "coins manquants"}</span></span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card" aria-labelledby="h-inf-shrines">
        <h2 id="h-inf-shrines">Shrines</h2>
        {x.shrines.length ? (
          <ul className="sources xp-list">
            {x.shrines.map((s) => (
              <li key={s.name + s.start}>
                <ItemImage name={s.name} fallback="lightning" size={26} />
                <span className="t"><b>{s.name}</b> <span className="dim">{s.effect}</span></span>
                <span className="n"><b>{left(s.end - now)}</b> <span className="dim">· {s.perDay > 0 ? `+${month(s.perDay)}/mois` : "non chiffré"}</span></span>
              </li>
            ))}
          </ul>
        ) : <p className="hint">Aucune shrine active.</p>}
      </section>
    </>
  );
}
