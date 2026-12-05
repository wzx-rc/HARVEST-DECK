import { useCallback, useEffect, useMemo, useState } from "react";
import { dayLabel } from "../../core/yakamon";
import { dailyGains, priceSeries, type PriceSeries, type YakaData } from "../../core/yakamon-data";
import { fmt, signed } from "../format";
import { bridge } from "../useAppState";

const W = 760, H = 260, L = 56, RP = 90, T = 16, B = 30;
const COLORS: Record<string, string> = { Lumber: "var(--wood)", "Iron Ore": "var(--ore)", "Clay Bricks": "var(--fruit)" };
const SPARE = ["var(--glass)", "var(--honey)", "var(--sheep)", "var(--sky)"];
const colorOf = (item: string, i: number) => COLORS[item] ?? SPARE[i % SPARE.length];
const short = (day: string) => { const [, m, d] = day.split("-"); return `${d}/${m}`; };
/** FLOWER amounts: three decimals under 1 (prices like 0,335), two above. */
const fl = (v: number) => fmt(v, Math.abs(v) < 1 && v !== 0 ? 3 : 2);
const sign = (v: number) => (v > 0.0005 ? "pos" : v < -0.0005 ? "neg" : "");

/**
 * Yakamon dashboard: the FLOWER balance day after day with what each day brought,
 * and the price of each resource as a line with one point a day. Reads yakamon/data.json.
 */
export function YakaDashboard() {
  const [data, setData] = useState<YakaData | null | undefined>(undefined);
  const load = useCallback(() => { const b = bridge(); if (b) void b.yakaData().then(setData); else setData(null); }, []);
  useEffect(load, [load]);

  const gains = useMemo(() => dailyGains(data), [data]);
  const prices = useMemo(() => priceSeries(data), [data]);
  const last = gains.at(-1);
  const lastBalance = [...gains].reverse().find((g) => g.balance !== null)?.balance ?? null;

  if (data === undefined) return null;

  return (
    <>
      <div className="top2">
        <span className="dim small">Chiffres relevés sur tes captures (data.json). Le gain d'un jour, c'est l'écart de solde avec le jour d'avant.</span>
        <button className="btn yk-btn" onClick={load}>Relire les données</button>
      </div>

      <div className="kpis">
        <div className="kpi">
          <div className="l">Solde FLOWER</div>
          <div className="v gold">{lastBalance !== null ? fl(lastBalance) : "—"}</div>
          <div className="d dim">{last ? dayLabel(last.day) : "Aucun solde relevé"}</div>
        </div>
        <div className="kpi">
          <div className="l">Gain du dernier jour</div>
          <div className={`v ${sign(last?.gain ?? 0)}`}>{last?.gain != null ? signed(last.gain) : "—"}</div>
          <div className="d dim">{last?.gain != null ? "FLOWER" : "Il faut le solde de deux jours"}</div>
        </div>
        <div className="kpi">
          <div className="l">Gains cumulés</div>
          <div className={`v ${sign(last?.total ?? 0)}`}>{gains.some((g) => g.gain !== null) ? signed(last!.total) : "—"}</div>
          <div className="d dim">{gains.length ? `depuis le ${dayLabel(gains[0].day).replace(/^(Aujourd'hui|Hier), /, "")}` : ""}</div>
        </div>
      </div>

      <section className="card" aria-labelledby="h-yk-gains">
        <h2 id="h-yk-gains">Gains quotidiens</h2>
        {!gains.length ? <p className="hint">Aucun solde relevé pour l'instant : ajoute une capture de ton solde FLOWER.</p> : (
          <table className="yk-table">
            <thead><tr><th>Jour</th><th>Solde</th><th>Gain du jour</th><th>Cumul</th></tr></thead>
            <tbody>
              {[...gains].reverse().map((g) => (
                <tr key={g.day}>
                  <td>{dayLabel(g.day)}</td>
                  <td>{g.balance !== null ? fl(g.balance) : "—"}</td>
                  <td className={sign(g.gain ?? 0)}>{g.gain !== null ? signed(g.gain) : <span className="dim">premier jour</span>}</td>
                  <td className={sign(g.total)}>{signed(g.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <PriceChart series={prices} />
    </>
  );
}

function PriceChart({ series }: { series: PriceSeries[] }) {
  const days = [...new Set(series.flatMap((s) => s.points.map((p) => p.day)))].sort();
  const values = series.flatMap((s) => s.points.map((p) => p.value));
  const hiRaw = Math.max(0, ...values);
  const step = niceStep(hiRaw || 1);
  const yMax = Math.max(step, Math.ceil((hiRaw * 1.08) / step) * step);
  const x = (i: number) => (days.length < 2 ? (L + W - RP) / 2 : L + (i / (days.length - 1)) * (W - L - RP));
  const y = (v: number) => T + ((yMax - v) / yMax) * (H - T - B);
  const ticks: number[] = [];
  for (let v = 0; v <= yMax + 1e-9; v += step) ticks.push(+v.toFixed(6));
  const every = Math.max(1, Math.ceil(days.length / 10));

  return (
    <section className="card" aria-labelledby="h-yk-prices">
      <h2 id="h-yk-prices">Prix des ressources</h2>
      <p className="hint">Prix plancher au marché, un point par jour (le dernier relevé du jour), en FLOWER par unité.</p>
      {!series.length ? <p className="hint">Aucun prix relevé pour l'instant.</p> : (
        <>
          <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img"
            aria-label={`Prix par jour : ${series.map((s) => `${s.item} ${fl(s.points.at(-1)!.value)}`).join(", ")} FLOWER`}>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={L} x2={W - RP} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--dim)" : "var(--line)"} strokeWidth="1" />
                <text x={L - 8} y={y(v) + 3} textAnchor="end">{fl(v)}</text>
              </g>
            ))}
            {days.map((d, i) => (i % every === 0 || i === days.length - 1 ? <text key={d} x={x(i)} y={H - 10} textAnchor="middle">{short(d)}</text> : null))}
            {series.map((s, si) => {
              const c = colorOf(s.item, si);
              const pts = s.points.map((p) => [x(days.indexOf(p.day)), y(p.value)] as const);
              const end = pts.at(-1)!;
              return (
                <g key={s.item}>
                  {pts.length > 1 ? <path d={pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join("")} fill="none" stroke={c} strokeWidth="1.75" strokeLinejoin="round" /> : null}
                  {s.points.map((p, i) => (
                    <circle key={p.day} cx={pts[i][0]} cy={pts[i][1]} r={i === pts.length - 1 ? 4.5 : 3} fill={c}>
                      <title>{`${s.item}, ${dayLabel(p.day)} : ${fl(p.value)} FLOWER`}</title>
                    </circle>
                  ))}
                  <text x={end[0] + 9} y={end[1] + 4} style={{ fill: c, fontWeight: 600, fontSize: 11 }}>{fl(s.points.at(-1)!.value)}</text>
                </g>
              );
            })}
          </svg>
          <div className="lg2">
            {series.map((s, si) => {
              const first = s.points[0].value, now = s.points.at(-1)!.value;
              const pct = first ? ((now - first) / first) * 100 : 0;
              return (
                <span key={s.item}>
                  <i style={{ background: colorOf(s.item, si) }} />{s.item} · {fl(now)}
                  {s.points.length > 1 ? <b className={sign(pct)}> {signed(pct, 1)} %</b> : null}
                </span>
              );
            })}
          </div>
          {days.length < 2 ? <p className="hint">Un seul jour relevé : la courbe se tracera dès la capture de demain.</p> : null}
        </>
      )}
    </section>
  );
}

function niceStep(span: number) {
  const raw = span / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p;
}
