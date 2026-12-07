import { useMemo } from "react";
import { dayChange, dayLabel, yakaCards, yakaSeries, type YakaEntry, type YakaSeries } from "../../core/yakamon";

const num = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(v) >= 100 ? 2 : Math.abs(v) >= 1 ? 3 : 4 });
const val = (s: YakaSeries, v: number) => `${num(v)}${s.unit === "FLOWER" ? " FL" : ""}`;
const short = (day: string) => { const [, m, d] = day.split("-").map(Number); return `${d}/${m}`; };

function Spark({ s }: { s: YakaSeries }) {
  const pts = s.points;
  if (pts.length < 2) return null;
  const W = 220, H = 44, vs = pts.map((p) => p.value), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const xy = pts.map((p, i) => [(i / (pts.length - 1)) * (W - 8) + 4, H - 6 - ((p.value - lo) / span) * (H - 12)]);
  const last = xy[xy.length - 1];
  return (
    <svg className="yk-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
      aria-label={`${pts.length} jours, de ${num(vs[0])} à ${num(vs[vs.length - 1])}`}>
      <polyline points={xy.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r="3" fill="var(--gold)" />
      {pts.map((p, i) => <title key={i}>{`${short(p.day)} : ${val(s, p.value)}`}</title>)}
    </svg>
  );
}

/** Tiles from the values read on the screenshots: last value, change since the day before, and the curve over the days. */
export function YakaDashboard({ entries, itemsOnly = false }: { entries: YakaEntry[]; itemsOnly?: boolean }) {
  const series = useMemo(() => yakaSeries(entries), [entries]);
  const cards = useMemo(() => yakaCards(series).filter((c) => !itemsOnly || c.main.item), [series, itemsOnly]);
  const days = [...new Set(entries.map((e) => e.day))].sort();
  if (!cards.length) return null;
  const last = [...entries].sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time)).pop()!;

  return (
    <section className="yk-dash" aria-label="Données lues sur les captures">
      <div className="yk-dash-head">
        <h3>Données</h3>
        <span className="dim small">
          {days.length > 1 ? `${days.length} jours, du ${short(days[0])} au ${short(days[days.length - 1])}` : "1 jour"}
          {" · "}dernier relevé {dayLabel(last.day).toLowerCase()}{last.time ? ` à ${last.time.slice(0, 5)}` : ""}
        </span>
      </div>
      <div className="yk-tiles">
        {cards.map((c) => {
          const p = c.main.points[c.main.points.length - 1];
          const ch = dayChange(c.main);
          return (
            <div key={c.name} className="kpi yk-tile">
              <div className="l">{c.name}{c.main.item ? <span className="dim"> · {c.main.label.toLowerCase()}</span> : null}</div>
              <div className="yk-val">{val(c.main, p.value)}</div>
              <div className="yk-sub small">
                {ch === undefined ? <span className="dim">au {short(p.day)}</span>
                  : <span className={ch >= 0 ? "up" : "down"}>{ch >= 0 ? "+" : "−"}{Math.abs(ch).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % depuis la veille</span>}
                {c.extra.map((x) => <span key={x.label} className="dim"> · {num(x.points[x.points.length - 1].value)} {x.label.toLowerCase()}</span>)}
              </div>
              <Spark s={c.main} />
            </div>
          );
        })}
      </div>
      {days.length < 2 ? <p className="dim small">Les courbes apparaîtront à partir du 2e jour de relevés.</p> : null}
    </section>
  );
}
