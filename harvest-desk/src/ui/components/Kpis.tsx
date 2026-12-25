import { MONTH, fmt, nf } from "../format";

/** Day, month (×30.4) and year (×365) totals, with the gain from the chosen options. */
export function Kpis({ total, base, goal = 0, rate }: { total: number; base: number; goal?: number; rate: number }) {
  const fl = (usd: number) => (rate > 0 ? `${nf(usd / rate)} FL` : "");
  const d = total - base;
  const on = d > 0.005;
  const opts = d - goal > 0.005;
  const rows = [
    { l: "Par jour", v: fmt(total) + " $", f: fl(total), dv: fmt(d) },
    { l: "Par mois", v: nf(total * MONTH) + " $", f: fl(total * MONTH), dv: nf(d * MONTH) },
    { l: "Par an", v: nf(total * 365) + " $", f: fl(total * 365), dv: nf(d * 365), hero: true },
  ];
  return (
    <div className="kpis">
      {rows.map((r) => (
        <div className="kpi" key={r.l}>
          <div className="l">{r.l}</div>
          <div className={"v" + (r.hero ? " gold" : "")}>{r.v}{r.f ? <small className="unit dim fl-eq"> ≈ {r.f}</small> : null}</div>
          <div className="d" aria-live="polite">{on ? `+${r.dv} $ ${goal > 0 ? (opts ? "avec l'objectif et tes options (simulation)" : "avec l'objectif (simulation)") : "avec tes options"}` : ""}</div>
        </div>
      ))}
    </div>
  );
}
