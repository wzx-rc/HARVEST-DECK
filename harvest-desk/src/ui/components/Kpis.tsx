import { MONTH, fmt, nf, usd } from "../format";
import type { SalesTrend } from "../../core/ledger";

/** Day, month (×30.4) and year (×365) totals, with the gain from the chosen options. */
export function Kpis({ total, base, goal = 0, rate, sales }: { total: number; base: number; goal?: number; rate: number; sales?: SalesTrend }) {
  const fl = (usd: number) => (rate > 0 ? `${nf(usd / rate)} FL` : "");
  const d = total - base;
  const on = d > 0.005;
  const opts = d - goal > 0.005;
  const rows = [
    { l: "Par jour", v: fmt(total) + " $", f: fl(total), dv: fmt(d) },
    { l: "Par mois", v: nf(total * MONTH) + " $", f: fl(total * MONTH), dv: nf(d * MONTH) },
    { l: "Par an", v: nf(total * 365) + " $", f: fl(total * 365), dv: nf(d * 365), hero: true },
  ];
  const cashed = sales ? (
    <div className="kpi" key="cashed" title={`Ventes de ressources, hors NFT, taxe déjà retirée. Moyenne 30 jours : ${fmt(sales.avg30, 1)} FL/jour. Suivi depuis le ${new Date(sales.since).toLocaleDateString("fr-FR")}.`}>
      <div className="l">Encaissé par jour <span className="dim">(ventes, 7 j)</span></div>
      <div className="v">{fmt(sales.avg7, 1)} FL<small className="unit dim fl-eq"> ≈ {usd(sales.avg7 * rate)}</small></div>
      <div className="d dim">30 jours : {fmt(sales.avg30, 1)} FL/jour</div>
    </div>
  ) : null;
  return (
    <div className={"kpis" + (sales ? " four" : "")}>
      {rows.map((r, i) => [i === 1 ? cashed : null,
        <div className="kpi" key={r.l}>
          <div className="l">{r.l}</div>
          <div className={"v" + (r.hero ? " gold" : "")}>{r.v}{r.f ? <small className="unit dim fl-eq"> ≈ {r.f}</small> : null}</div>
          <div className="d" aria-live="polite">{on ? `+${r.dv} $ ${goal > 0 ? (opts ? "avec l'objectif et tes options (simulation)" : "avec l'objectif (simulation)") : "avec tes options"}` : ""}</div>
        </div>])}
    </div>
  );
}
