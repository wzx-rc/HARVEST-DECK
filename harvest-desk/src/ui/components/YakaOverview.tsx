import { CHART_W } from "../chartSize";
import { useMemo, useState } from "react";
import { dayKey, dayLabel } from "../../core/yakamon";
import { balanceWindow, dailyGains, priceSeries, type GainDay, type PriceSeries, type YakaData } from "../../core/yakamon-data";
import { fmt, signed } from "../format";
import { usePersisted } from "../usePersisted";
import { YakaDashboard } from "./YakaDashboard";

const W = CHART_W, H = 260, L = 56, RP = 90, T = 16, B = 30;
const COLORS: Record<string, string> = { Lumber: "var(--wood)", "Iron Ore": "var(--ore)", "Clay Bricks": "var(--fruit)" };
const SPARE = ["var(--glass)", "var(--honey)", "var(--sheep)", "var(--sky)"];
const colorOf = (item: string, i: number) => COLORS[item] ?? SPARE[i % SPARE.length];
const short = (day: string) => { const [, m, d] = day.split("-"); return `${d}/${m}`; };
/** FLOWER amounts: three decimals under 1 (prices like 0,335), two above. */
const fl = (v: number) => fmt(v, Math.abs(v) < 1 && v !== 0 ? 3 : 2);
const sign = (v: number) => (v > 0.0005 ? "pos" : v < -0.0005 ? "neg" : "");

/**
 * Yakamon overview tab: the FLOWER balance day after day with what each day brought,
 * and the price of each resource as a line with one point a day. Reads yakamon/data.json.
 */
export function YakaOverview({ part, data, onReload }: { part: "prices" | "gains"; data: YakaData | undefined; onReload: () => void }) {
  const load = onReload;

  const gains = useMemo(() => dailyGains(data), [data]);
  const prices = useMemo(() => priceSeries(data), [data]);
  const last = gains.at(-1);
  const lastBalance = [...gains].reverse().find((g) => g.balance !== null)?.balance ?? null;
  // Gain over the last n days: cumul today minus cumul n days before (start of tracking if younger).
  const over = (n: number) => {
    if (!last || !gains.some((g) => g.gain !== null)) return null;
    const cut = new Date(`${last.day}T12:00:00`); cut.setDate(cut.getDate() - n);
    const key = dayKey(cut.getTime());
    const before = [...gains].reverse().find((g) => g.day <= key);
    const days = before ? n : Math.max(1, (Date.parse(`${last.day}T12:00:00`) - Date.parse(`${gains[0].day}T12:00:00`)) / 86_400_000);
    return { gain: last.total - (before?.total ?? 0), full: !!before, days };
  };
  const g7 = over(7), g30 = over(30);

  if (data === undefined) return null;
  const head = (text: string) => (
    <div className="top2">
      <span className="dim small">{text}</span>
      <button className="btn yk-btn" onClick={load}>Relire les données</button>
    </div>
  );

  if (part === "prices") {
    return (
      <>
        {head("Prix plancher relevés sur tes captures, en FLOWER par unité.")}
        <YakaDashboard entries={[...(data?.trading ?? []), ...(data?.gain ?? [])]} itemsOnly />
        <PriceChart series={prices} />
      </>
    );
  }

  return (
    <>
      {head("Solde relevé sur tes captures. Le gain d'un jour, c'est l'écart de solde avec le jour d'avant.")}

      <div className="kpis five">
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
        {([["7 derniers jours", g7], ["30 derniers jours", g30]] as const).map(([l, g]) => (
          <div className="kpi" key={l}>
            <div className="l">Gain des {l}</div>
            <div className={`v ${sign(g?.gain ?? 0)}`}>{g ? signed(g.gain) : "—"}</div>
            <div className="d dim">{g ? `${g.full ? "" : "depuis le début · "}≈ ${fl(g.gain / g.days)} FL/jour` : ""}</div>
          </div>
        ))}
        <div className="kpi">
          <div className="l">Gains cumulés</div>
          <div className={`v ${sign(last?.total ?? 0)}`}>{gains.some((g) => g.gain !== null) ? signed(last!.total) : "—"}</div>
          <div className="d dim">{gains.length ? `depuis le ${dayLabel(gains[0].day).replace(/^(Aujourd'hui|Hier), /, "")}` : ""}</div>
        </div>
      </div>

      <BalanceChart gains={gains} />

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
  const [hover, setHover] = useState<number | null>(null);
  const hd = hover !== null ? days[hover] : null;
  const tipLines: TipLine[] = hd ? series.flatMap((s, si) => {
    const i = s.points.findIndex((p) => p.day === hd);
    if (i < 0) return [];
    const prev = s.points[i - 1];
    const pct = prev?.value ? ((s.points[i].value - prev.value) / prev.value) * 100 : null;
    return [{ text: `${s.item} : ${fl(s.points[i].value)} FL${pct !== null ? `  ${signed(pct, 1)} %` : ""}`, color: colorOf(s.item, si) }];
  }) : [];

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
                    <circle key={p.day} cx={pts[i][0]} cy={pts[i][1]} r={p.day === hd ? 5.5 : i === pts.length - 1 ? 4.5 : 3} fill={c} />
                  ))}
                  <text x={end[0] + 9} y={end[1] + 4} style={{ fill: c, fontWeight: 600, fontSize: 11 }}>{fl(s.points.at(-1)!.value)}</text>
                </g>
              );
            })}
            {hd ? <Tip x={x(hover!)} title={dayLabel(hd)} lines={tipLines} /> : null}
            <DayBands xs={days.map((_, i) => x(i))} onDay={setHover} />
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

const PERIODS = [{ n: 7, label: "7 jours" }, { n: 30, label: "30 jours" }] as const;

/** The FLOWER balance day after day over the last 7 or 30 days, ending today. */
function BalanceChart({ gains }: { gains: GainDay[] }) {
  const [n, setN] = usePersisted<number>("yakamon.balanceDays", 7);
  const today = dayKey(Date.now());
  const lastDay = gains.at(-1)?.day ?? today;
  const { days, points, change } = useMemo(() => balanceWindow(gains, n, lastDay > today ? lastDay : today), [gains, n, lastDay, today]);
  const vs = points.map((p) => p.value);
  const lo0 = vs.length ? Math.min(...vs) : 0, hi0 = vs.length ? Math.max(...vs) : 1;
  const pad = Math.max((hi0 - lo0) * 0.15, hi0 * 0.005, 1);
  const step = niceStep(hi0 + pad - (lo0 - pad));
  const lo = Math.floor((lo0 - pad) / step) * step, hi = Math.ceil((hi0 + pad) / step) * step;
  const x = (day: string) => L + (days.indexOf(day) / Math.max(1, days.length - 1)) * (W - L - RP);
  const y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(+v.toFixed(6));
  const every = n > 7 ? 5 : 1;
  const pts = points.map((p) => [x(p.day), y(p.value)] as const);
  const path = pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join("");
  const end = pts.at(-1);
  const [hover, setHover] = useState<number | null>(null);
  const hp = hover !== null ? points[hover] : null;
  const hg = hp ? gains.find((g) => g.day === hp.day) : undefined;
  const tipLines: TipLine[] = hp ? [
    hg?.gain != null ? { text: `Gain du jour : ${signed(hg.gain)} FL`, cls: sign(hg.gain) } : { text: "Gain du jour : premier relevé", cls: "dim" },
    { text: `Solde : ${fl(hp.value)} FL` },
  ] : [];

  return (
    <section className="card" aria-labelledby="h-yk-balance">
      <div className="top2">
        <h2 id="h-yk-balance">Solde FL</h2>
        <div className="seg" role="group" aria-label="Période">
          {PERIODS.map((p) => <button key={p.n} className="btn" aria-pressed={n === p.n} onClick={() => setN(p.n)}>{p.label}</button>)}
        </div>
        {change !== null ? <span className={`small ${sign(change)}`}>{signed(change)} FL sur la période</span> : null}
      </div>
      {!points.length ? <p className="hint">Aucun solde relevé sur cette période.</p> : (
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label={`Solde FL sur ${n} jours : ${points.map((p) => `${short(p.day)} ${fl(p.value)}`).join(", ")}`}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - RP} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
              <text x={L - 8} y={y(v) + 3} textAnchor="end">{fmt(v, step < 1 ? 1 : 0)}</text>
            </g>
          ))}
          {days.map((d, i) => (i % every === 0 || i === days.length - 1 ? <text key={d} x={x(d)} y={H - 10} textAnchor="middle">{short(d)}</text> : null))}
          {pts.length > 1 ? (
            <>
              <path d={`${path}L${pts.at(-1)![0].toFixed(1)},${(H - B).toFixed(1)}L${pts[0][0].toFixed(1)},${(H - B).toFixed(1)}Z`} fill="var(--gold)" opacity=".12" />
              <path d={path} fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinejoin="round" />
            </>
          ) : null}
          {points.map((p, i) => (
            <circle key={p.day} cx={pts[i][0]} cy={pts[i][1]} r={i === hover ? 5.5 : i === pts.length - 1 ? 4.5 : 3} fill="var(--gold)" />
          ))}
          {end ? <text x={end[0] + 9} y={end[1] + 4} style={{ fill: "var(--gold)", fontWeight: 600, fontSize: 11 }}>{fl(points.at(-1)!.value)}</text> : null}
          {hp ? <Tip x={pts[hover!][0]} title={dayLabel(hp.day)} lines={tipLines} /> : null}
          <DayBands xs={pts.map((p) => p[0])} onDay={setHover} />
        </svg>
      )}
    </section>
  );
}

interface TipLine { text: string; color?: string; cls?: string }

/** Invisible columns, one per day, that report which day the mouse is over. */
function DayBands({ xs, onDay }: { xs: number[]; onDay: (i: number | null) => void }) {
  return (
    <g onMouseLeave={() => onDay(null)}>
      {xs.map((cx, i) => {
        const a = i ? (xs[i - 1] + cx) / 2 : L, b = i < xs.length - 1 ? (cx + xs[i + 1]) / 2 : W - RP;
        return <rect key={i} x={Math.min(a, cx - 12)} y={T} width={Math.max(b, cx + 12) - Math.min(a, cx - 12)} height={H - T - B} fill="transparent" onMouseEnter={() => onDay(i)} />;
      })}
    </g>
  );
}

/** A small box next to the hovered day, with a guide line down to the axis. */
function Tip({ x, title, lines }: { x: number; title: string; lines: TipLine[] }) {
  const w = 196, lh = 17, h = 26 + lines.length * lh;
  const left = x + 14 + w > W ? x - 14 - w : x + 14;
  return (
    <g className="yk-tip" pointerEvents="none">
      <line x1={x} x2={x} y1={T} y2={H - B} stroke="var(--dim)" strokeDasharray="3 3" strokeWidth="1" />
      <rect x={left} y={T} width={w} height={h} rx="8" fill="var(--raise)" stroke="var(--line-strong)" />
      <text x={left + 12} y={T + 18} className="yk-tip-title">{title}</text>
      {lines.map((l, i) => (
        <text key={i} x={left + 12} y={T + 18 + (i + 1) * lh} className={`yk-tip-line ${l.cls ?? ""}`} style={l.color ? { fill: l.color } : undefined}>{l.text}</text>
      ))}
    </g>
  );
}
