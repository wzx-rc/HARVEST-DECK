import { useEffect, useMemo, useState } from "react";
import { TRACKED, priceSeries, type PricePoint } from "../../core/resourcePrices";
import type { AppState } from "../../shared/types";
import { ItemImage } from "../ItemImage";
import { fmt, signed } from "../format";
import { bridge } from "../useAppState";
import { usePersisted } from "../usePersisted";

const PERIODS = [{ k: "7", label: "7 jours", days: 7 }, { k: "30", label: "30 jours", days: 30 }, { k: "all", label: "Tout", days: Infinity }] as const;
const W = 420, H = 64, P = 4;
const when = (t: number) => new Date(t).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** Enough decimals for cheap resources (Merino Wool ~0.007 FL) and dear ones (Obsidian ~14 FL). */
const fl = (v: number) => fmt(v, v >= 10 ? 2 : v >= 1 ? 3 : v >= 0.1 ? 3 : 4);

/** Example history for the browser preview: a walk around today's price. */
function demoHistory(now: number, today: Record<string, number>): PricePoint[] {
  const out: PricePoint[] = [];
  for (let t = now - 32 * 86_400_000, i = 0; t <= now; t += 6 * 3_600_000, i++) {
    const prices: Record<string, number> = {};
    TRACKED.forEach(({ name }, j) => { if (today[name]) prices[name] = today[name] * (1 + 0.12 * Math.sin(i / (6 + j) + j) - 0.06 * Math.cos(i / 11)); });
    out.push({ at: t, prices });
  }
  return out;
}

/**
 * "Prix des ressources": the price of each resource Wzx sells, saved with each reading,
 * one small chart per resource over 7 days, 30 days or everything.
 */
export function PricesView({ state }: { state: AppState }) {
  const market = state.market!;
  const [hist, setHist] = useState<PricePoint[] | null>(null);
  const [period, setPeriod] = usePersisted<(typeof PERIODS)[number]["k"]>("prices.period", "30");
  const now = Date.now();

  useEffect(() => {
    const b = bridge();
    if (b?.priceHistory) b.priceHistory().then(setHist).catch(() => setHist([]));
    else setHist(demoHistory(now, market.prices));
  }, []);

  const days = PERIODS.find((p) => p.k === period)!.days;
  const today: PricePoint = { at: now, prices: market.prices };
  const all = useMemo(() => [...(hist ?? []), today], [hist, market]);
  const since = (hist ?? []).reduce((a, p) => Math.min(a, p.at), now);

  return (
    <section className="card prices" aria-labelledby="h-prices">
      <div className="top2">
        <h2 id="h-prices">Prix des ressources</h2>
        <div className="seg" role="group" aria-label="Période">
          {PERIODS.map((p) => <button key={p.k} className="btn" aria-pressed={period === p.k} onClick={() => setPeriod(p.k)}>{p.label}</button>)}
        </div>
      </div>
      <p className="hint">
        Prix de vente au marketplace (dernière vente), en FL, relevé à chaque lecture de la ferme
        {hist && hist.length ? `, depuis le ${new Date(since).toLocaleDateString("fr-FR")}` : ". L'historique commence avec cette version"}.
      </p>
      {hist === null ? <p className="hint">Lecture de l'historique…</p> : (
        <ul className="price-list">
          {TRACKED.map((r, i) => (
            <PriceRow key={r.name} name={r.name} fr={r.fr} icon={r.icon} points={all} days={days} now={now} usd={market.flowerUsd} gap={i === TRACKED.length - 2} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PriceRow({ name, fr, icon, points, days, now, usd, gap }: { name: string; fr: string; icon: string; points: PricePoint[]; days: number; now: number; usd: number; gap: boolean }) {
  const s = useMemo(() => priceSeries(points, name, days, now), [points, name, days, now]);
  const [hover, setHover] = useState<number | null>(null);
  const pts = s.pts;
  const t0 = pts[0]?.at ?? now, t1 = Math.max(pts.at(-1)?.at ?? now, t0 + 1);
  const lo = s.min ?? 0, hi = s.max ?? 1, pad = Math.max((hi - lo) * 0.12, hi * 0.01);
  const x = (t: number) => P + ((t - t0) / (t1 - t0)) * (W - 2 * P);
  const y = (v: number) => P + ((hi + pad - v) / (hi - lo + 2 * pad || 1)) * (H - 2 * P);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const up = (s.change ?? 0) >= 0;
  const color = s.change === null || Math.abs(s.change) < 0.005 ? "var(--dim)" : up ? "var(--sheep)" : "var(--loss)";
  const hp = hover !== null ? pts[hover] : null;

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const sx = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(x(p.at) - sx) < Math.abs(x(pts[best].at) - sx)) best = i; });
    setHover(pts.length ? best : null);
  };

  return (
    <li className={`price-row${gap ? " gap" : ""}`}>
      <span className="price-name"><ItemImage name={name} fallback={icon} size={26} /><span><strong>{fr}</strong>{fr !== name ? <small className="dim"> {name}</small> : null}</span></span>
      <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${fr} : ${s.last !== null ? fl(s.last) : "—"} FL`}>
        {pts.length > 1 ? (
          <>
            <path d={`${path}L${x(pts.at(-1)!.at).toFixed(1)},${H}L${x(pts[0].at).toFixed(1)},${H}Z`} fill={color} opacity=".12" />
            <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </>
        ) : null}
        {hp ? <line x1={x(hp.at)} x2={x(hp.at)} y1={0} y2={H} stroke="var(--dim)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" /> : null}
        <rect x={0} y={0} width={W} height={H} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      <span className="price-now">
        {hp ? <><b>{fl(hp.v)} FL</b><small className="dim">{when(hp.at)}</small></>
          : <><b>{s.last !== null ? `${fl(s.last)} FL` : "—"}</b><small className="dim">{s.last !== null ? `${fmt(s.last * usd, 4)} $` : "pas de prix"}</small></>}
      </span>
      <span className={`price-change ${s.change === null ? "dim" : up ? "pos" : "neg"}`}>{s.change === null || pts.length < 2 ? "—" : `${signed(s.change * 100, 1)} %`}</span>
    </li>
  );
}
