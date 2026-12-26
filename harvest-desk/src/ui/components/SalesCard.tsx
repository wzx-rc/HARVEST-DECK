import { CHART_W } from "../chartSize";
import { resourceSales } from "../../core/ledger";
import type { LedgerEntry } from "../../core/ledger";
import { dayLabel, fmt, usd } from "../format";

const fl = (v: number) => `${fmt(v, v >= 100 ? 0 : 1)} FL`;

/** FLOWER really cashed from selling resources (NFT trades left out), with a 7-day moving average. */
export function SalesCard({ ledger, now, rate }: { ledger: LedgerEntry[]; now: number; rate: number }) {
  const s = resourceSales(ledger, now);
  const W = CHART_W, H = 120, L = 8, R = 8, T = 10, B = 18;
  const hi = Math.max(1, ...s.days.map((d) => Math.max(d.fl, d.avg7)));
  const n = Math.max(1, s.days.length), bw = (W - L - R) / n;
  const y = (v: number) => T + (1 - v / hi) * (H - T - B);
  const line = s.days.map((d, i) => `${i ? "L" : "M"}${(L + (i + 0.5) * bw).toFixed(1)} ${y(d.avg7).toFixed(1)}`).join(" ");
  return (
    <section className="card" aria-labelledby="h-sales">
      <div className="top2">
        <h2 id="h-sales">Ventes de ressources encaissées</h2>
        <span className="spacer" />
        <span className="dim small">hors NFT · suivi depuis le {new Date(s.since).toLocaleDateString("fr-FR")}</span>
      </div>
      <div className="sales-kpis">
        <div><span className="dim small">Moyenne 7 jours</span><b className="gold">{fl(s.avg7)}<small className="dim"> /jour · {usd(s.avg7 * rate)}</small></b></div>
        <div><span className="dim small">Moyenne 30 jours</span><b>{fl(s.avg30)}<small className="dim"> /jour · {usd(s.avg30 * rate)}</small></b></div>
        <div><span className="dim small">Depuis le début</span><b>{fl(s.avgAll)}<small className="dim"> /jour</small></b></div>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="FL encaissé par jour en vendant des ressources, et moyenne sur 7 jours">
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--line)" />
        {s.days.map((d, i) => (
          <rect key={d.t} x={L + i * bw + bw * 0.18} width={bw * 0.64} y={y(d.fl)} height={y(0) - y(d.fl)} rx="2" fill="var(--sheep)" opacity="0.55">
            <title>{`${dayLabel(d.t)} : ${fl(d.fl)} · moyenne 7 j ${fl(d.avg7)}`}</title>
          </rect>
        ))}
        <path d={line} fill="none" stroke="var(--gold)" strokeWidth="2.2" />
        {s.days.length ? <text x={L} y={H - 4}>{dayLabel(s.days[0].t)}</text> : null}
        {s.days.length ? <text x={W - R} y={H - 4} textAnchor="end">aujourd'hui</text> : null}
      </svg>
      <p className="hint">FL qui arrivent sur ton solde quand une annonce de ressource se vend (taxe déjà retirée). Barres : chaque jour. Ligne : moyenne sur 7 jours. Un achat fait dans la même heure qu'une vente la réduit d'autant.</p>
    </section>
  );
}
