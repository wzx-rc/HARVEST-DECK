import { dayKey, dayLabel } from "../../core/yakamon";
import { balanceWindow, type GainDay } from "../../core/yakamon-data";
import { fmt, signed } from "../format";
import { usePersisted } from "../usePersisted";

const W = 760, H = 240, L = 64, RP = 70, T = 18, B = 30;
const RANGES = [{ k: 7, label: "7 j" }, { k: 30, label: "30 j" }] as const;
const short = (day: string) => { const [, m, d] = day.split("-"); return `${d}/${m}`; };
const sign = (v: number) => (v > 0.0005 ? "pos" : v < -0.0005 ? "neg" : "");

/** The FLOWER balance read on the screenshots, one point a day, over the last 7 or 30 days. */
export function YakaBalanceChart({ gains, now = Date.now() }: { gains: GainDay[]; now?: number }) {
  const [range, setRange] = usePersisted<7 | 30>("yakamon.balanceRange", 7);
  const { days, points, change } = balanceWindow(gains, range, dayKey(now));

  const vs = points.map((p) => p.balance);
  const lo0 = vs.length ? Math.min(...vs) : 0, hi0 = vs.length ? Math.max(...vs) : 1;
  const pad = Math.max((hi0 - lo0) * 0.15, hi0 * 0.002, 1);
  const step = niceStep(hi0 - lo0 + 2 * pad);
  const yMin = Math.floor((lo0 - pad) / step) * step, yMax = Math.ceil((hi0 + pad) / step) * step;
  const x = (day: string) => L + (days.indexOf(day) / Math.max(1, days.length - 1)) * (W - L - RP);
  const y = (v: number) => T + ((yMax - v) / (yMax - yMin)) * (H - T - B);
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) ticks.push(+v.toFixed(6));
  const every = range === 7 ? 1 : 5;
  const xy = points.map((p) => [x(p.day), y(p.balance)] as const);
  const line = xy.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join("");
  const end = xy.at(-1);

  return (
    <section className="card" aria-labelledby="h-yk-balance">
      <div className="yk-card-head">
        <h2 id="h-yk-balance">Solde FLOWER</h2>
        <span className="grow" />
        <div className="seg" role="tablist" aria-label="Période">
          {RANGES.map((r) => (
            <button key={r.k} role="tab" className="btn" aria-selected={range === r.k} aria-pressed={range === r.k} onClick={() => setRange(r.k)}>{r.label}</button>
          ))}
        </div>
      </div>
      <p className="hint">
        Un point par jour (le dernier solde relevé du jour).{" "}
        {change !== null ? <>Sur {range} jours : <b className={sign(change)}>{signed(change)} FLOWER</b>.</> : points.length ? "Il faut deux jours relevés dans la période pour voir l'écart." : `Aucun solde relevé sur les ${range} derniers jours.`}
      </p>
      {points.length ? (
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label={`Solde FLOWER sur ${range} jours : ${points.map((p) => `${short(p.day)} ${fmt(p.balance)}`).join(", ")}`}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - RP} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
              <text x={L - 8} y={y(v) + 3} textAnchor="end">{fmt(v, step < 1 ? 2 : 0)}</text>
            </g>
          ))}
          {days.map((d, i) => (i % every === 0 || i === days.length - 1 ? <text key={d} x={x(d)} y={H - 10} textAnchor="middle">{short(d)}</text> : null))}
          {xy.length > 1 ? (
            <>
              <path d={`${line} L${xy.at(-1)![0]},${y(yMin)} L${xy[0][0]},${y(yMin)}Z`} fill="var(--gold)" opacity=".08" />
              <path d={line} fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinejoin="round" />
            </>
          ) : null}
          {points.map((p, i) => (
            <circle key={p.day} cx={xy[i][0]} cy={xy[i][1]} r={i === points.length - 1 ? 4.5 : 3} fill="var(--gold)">
              <title>{`${dayLabel(p.day)} : ${fmt(p.balance)} FLOWER${p.gain !== null ? ` (${signed(p.gain)} sur la journée)` : ""}`}</title>
            </circle>
          ))}
          {end ? <text x={end[0] + 9} y={end[1] + 4} style={{ fill: "var(--gold)", fontWeight: 600, fontSize: 12 }}>{fmt(points.at(-1)!.balance)}</text> : null}
        </svg>
      ) : null}
    </section>
  );
}

function niceStep(span: number) {
  const raw = Math.max(span, 1e-6) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p;
}
