import { CHART_W } from "../chartSize";
import { useEffect, useState } from "react";
import { createdSeries, globalHealth, type GlobalData } from "../../core/global";
import { bridge } from "../useAppState";
import { fmt, nf } from "../format";
import seed from "../../core/data/global-seed.json";

/** The seed (counted when the tab was made) under whatever the nightly job has added since. */
const withSeed = (d: GlobalData | null): GlobalData => ({
  days: { ...(seed as GlobalData).days, ...(d?.days ?? {}) },
  created: { ...(seed as GlobalData).created, ...(d?.created ?? {}) },
});

const pct = (v: number) => `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v) * 100, 0)} %`;
const cls = (v: number) => (v > 0.05 ? "pos" : v < -0.05 ? "neg" : "dim");
const short = (day: string) => { const [, m, d] = day.split("-"); return `${d}/${m}`; };
const long = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

/**
 * "Data Global": how Sunflower Land itself is doing, from the game's public nightly dumps
 * (counts only): players active, new farms per day, and whether that goes up, holds or drops.
 */
export function GlobalView() {
  const [data, setData] = useState<GlobalData | null | undefined>(undefined);
  const load = () => {
    const b = bridge();
    if (b?.globalData) b.globalData().then((d) => setData(withSeed(d))).catch(() => setData(withSeed(null)));
    else setData(withSeed(null));
  };
  useEffect(load, []);

  const h = globalHealth(data ?? undefined);
  if (data === undefined) return <p className="hint">Lecture des chiffres du jeu…</p>;
  if (!h) {
    return (
      <div className="banner"><p>Pas encore de chiffres. Ils sont calculés chaque soir à partir des sauvegardes publiques du jeu : reviens demain, ou vérifie ta connexion.</p>
        <button className="btn" onClick={load}>Réessayer</button></div>
    );
  }
  const series = createdSeries(data ?? undefined);
  const days = Object.keys(data!.days).sort();
  const real = h.last.a90 - h.last.bl;

  return (
    <>
      <div className={`banner global-${h.trend}`}>
        <p>
          <b>{h.verdict}.</b>{" "}
          Nouveaux joueurs : {nf(h.new7)} par jour cette semaine contre {nf(h.new30)} le mois d'avant (<span className={cls(h.newChange)}>{pct(h.newChange)}</span>).{" "}
          {h.activeChange !== null
            ? <>Joueurs actifs par jour : <span className={cls(h.activeChange)}>{pct(h.activeChange)}</span> depuis le {long(h.activeFrom!)}.</>
            : "Les joueurs actifs sont suivis depuis aujourd'hui : leur tendance arrive avec les prochains relevés."}
        </p>
      </div>

      <div className="kpis four">
        <div className="kpi">
          <div className="l">Actifs sur 24 h</div>
          <div className="v gold">{nf(h.last.a1)}</div>
          <div className="d dim">{h.activeChange !== null ? <span className={cls(h.activeChange)}>{pct(h.activeChange)} depuis le {short(h.activeFrom!)}</span> : `relevé du ${long(h.day)}`}</div>
        </div>
        <div className="kpi">
          <div className="l">Actifs sur 7 jours / 30 jours</div>
          <div className="v">{nf(h.last.a7)}<small className="unit dim"> / {nf(h.last.a30)}</small></div>
          <div className="d dim">{fmt(h.stickiness * 100, 0)} % des actifs du mois jouent chaque jour</div>
        </div>
        <div className="kpi">
          <div className="l">Nouveaux joueurs par jour</div>
          <div className="v">{nf(h.new7)}</div>
          <div className="d"><span className={cls(h.newChange)}>{pct(h.newChange)}</span> <span className="dim">contre {nf(h.new30)} le mois d'avant</span></div>
        </div>
        <div className="kpi">
          <div className="l">Fermes créées en tout</div>
          <div className="v">{nf(h.last.total)}</div>
          <div className="d dim">{fmt((h.last.a30 / h.last.total) * 100, 1)} % ont joué ce mois-ci</div>
        </div>
      </div>

      <Created series={series} />

      <div className="grid">
        <section className="card" aria-labelledby="h-g-ret">
          <h2 id="h-g-ret">Les nouveaux restent-ils ?</h2>
          <p className="big-figure">{h.last.ret !== null ? `${fmt(h.last.ret * 100, 0)} %` : "—"}</p>
          <p className="hint">Part des fermes créées il y a 8 à 14 jours qui ont encore joué cette semaine. Beaucoup d'inscriptions avec peu de joueurs qui restent, ce sont des curieux ou des bots.</p>
          <p className="hint">Sur 90 jours : {nf(h.last.a90)} fermes actives, dont {nf(h.last.bl)} bloquées par le jeu (bots, multi-comptes), soit {nf(real)} vrais joueurs au plus.</p>
        </section>
        <section className="card" aria-labelledby="h-g-days">
          <h2 id="h-g-days">Relevés</h2>
          <table className="yk-table">
            <thead><tr><th>Jour</th><th>Actifs 24 h</th><th>7 j</th><th>30 j</th><th>Total</th></tr></thead>
            <tbody>
              {[...days].reverse().slice(0, 14).map((d) => {
                const x = data!.days[d];
                return <tr key={d}><td>{short(d)}</td><td>{nf(x.a1)}</td><td>{nf(x.a7)}</td><td>{nf(x.a30)}</td><td>{nf(x.total)}</td></tr>;
              })}
            </tbody>
          </table>
          <p className="hint">Un relevé par soir. Le jeu ne garde ses sauvegardes que 8 jours : l'historique des actifs se construit jour après jour.</p>
        </section>
      </div>
    </>
  );
}

function Created({ series }: { series: { day: string; n: number; avg7: number }[] }) {
  const W = CHART_W, H = 220, L = 44, R = 12, T = 12, B = 24;
  if (!series.length) return null;
  const hi = Math.max(1, ...series.map((d) => d.n));
  const bw = (W - L - R) / series.length;
  const y = (v: number) => T + (1 - v / hi) * (H - T - B);
  const line = series.map((d, i) => `${i ? "L" : "M"}${(L + (i + 0.5) * bw).toFixed(1)} ${y(d.avg7).toFixed(1)}`).join(" ");
  const every = Math.ceil(series.length / 8);
  return (
    <section className="card" aria-labelledby="h-g-new">
      <div className="top2">
        <h2 id="h-g-new">Nouveaux joueurs par jour</h2>
        <span className="spacer" />
        <span className="dim small">barres : chaque jour · ligne : moyenne sur 7 jours</span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Fermes créées chaque jour et moyenne sur 7 jours">
        {[hi, hi / 2, 0].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={L - 8} y={y(v) + 3} textAnchor="end">{nf(v)}</text>
          </g>
        ))}
        {series.map((d, i) => (
          <rect key={d.day} x={L + i * bw + bw * 0.15} width={bw * 0.7} y={y(d.n)} height={y(0) - y(d.n)} rx="1.5" fill="var(--sheep)" opacity="0.5">
            <title>{`${long(d.day)} : ${nf(d.n)} nouvelles fermes · moyenne 7 j ${nf(d.avg7)}`}</title>
          </rect>
        ))}
        <path d={line} fill="none" stroke="var(--gold)" strokeWidth="2.2" />
        {series.map((d, i) => (i % every === 0 ? <text key={d.day} x={L + (i + 0.5) * bw} y={H - 6} textAnchor="middle">{short(d.day)}</text> : null))}
      </svg>
    </section>
  );
}
