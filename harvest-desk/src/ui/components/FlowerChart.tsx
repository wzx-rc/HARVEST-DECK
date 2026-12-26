import { CHART_W } from "../chartSize";
import { useEffect, useMemo, useState } from "react";
import { rateWindow, type RatePoint } from "../../core/flowerPrice";
import { fmt, signed } from "../format";
import { Icon } from "../icons";
import { bridge } from "../useAppState";
import { usePersisted } from "../usePersisted";

const W = CHART_W, H = 280, L = 60, R = 70, T = 16, B = 30;
const PERIODS = [{ k: "7", label: "7 jours", days: 7 }, { k: "30", label: "30 jours", days: 30 }, { k: "all", label: "Tout", days: Infinity }] as const;
const usd = (v: number) => `${fmt(v, 4)} $`;
const when = (t: number) => new Date(t).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const dayShort = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });

/** Example history for the browser preview: a gentle walk around today's price. */
function demoHistory(now: number, today: number): RatePoint[] {
  const out: RatePoint[] = [];
  let v = today * 0.9;
  for (let t = now - 32 * 86_400_000; t <= now; t += 6 * 3_600_000) {
    v = Math.max(0.05, v * (1 + Math.sin(t / 2.3e8) * 0.01 + (Math.cos(t / 7e7) * 0.006)));
    out.push({ at: t, usd: +v.toFixed(5) });
  }
  out.push({ at: now, usd: today });
  return out;
}

function niceStep(span: number) {
  const raw = span / 5, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p;
}

/** "Cours du FLOWER": the price saved with each reading, over 7 days, 30 days or since the app was installed. */
export function FlowerChart({ today, onClose }: { today?: number; onClose: () => void }) {
  const [hist, setHist] = useState<RatePoint[] | null>(null);
  const [period, setPeriod] = usePersisted<(typeof PERIODS)[number]["k"]>("flower.period", "30");
  const [hover, setHover] = useState<number | null>(null);
  const now = Date.now();

  useEffect(() => {
    const b = bridge();
    if (b) b.flowerHistory().then(setHist).catch(() => setHist([]));
    else setHist(demoHistory(now, today ?? 0.14));
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const days = PERIODS.find((p) => p.k === period)!.days;
  const all = useMemo(() => [...(hist ?? []), ...(today ? [{ at: now, usd: today }] : [])], [hist, today]);
  const w = useMemo(() => rateWindow(all, days, now), [all, days]);
  const pts = w.points;
  const t0 = pts[0]?.at ?? now, t1 = Math.max(pts.at(-1)?.at ?? now, t0 + 1);
  const lo0 = w.min?.usd ?? 0, hi0 = w.max?.usd ?? 1;
  const pad = Math.max((hi0 - lo0) * 0.15, hi0 * 0.01);
  const step = niceStep(hi0 - lo0 + 2 * pad);
  const lo = Math.floor((lo0 - pad) / step) * step, hi = Math.ceil((hi0 + pad) / step) * step;
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-12; v += step) ticks.push(+v.toFixed(6));
  const xTicks = Array.from({ length: 6 }, (_, i) => t0 + ((t1 - t0) * i) / 5);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)},${y(p.usd).toFixed(1)}`).join("");
  const hp = hover !== null ? pts[hover] : null;

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const sx = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(x(p.at) - sx) < Math.abs(x(pts[best].at) - sx)) best = i; });
    setHover(pts.length ? best : null);
  };

  return (
    <div className="yk-view fl-modal" role="dialog" aria-modal="true" aria-label="Cours du FLOWER" onClick={onClose}>
      <section className="card fl-card" onClick={(e) => e.stopPropagation()}>
        <div className="top2">
          <h2>Cours du FLOWER</h2>
          <div className="seg" role="group" aria-label="Période">
            {PERIODS.map((p) => <button key={p.k} className="btn" aria-pressed={period === p.k} onClick={() => setPeriod(p.k)}>{p.label}</button>)}
          </div>
          <span className="grow" />
          <button className="iconbtn" aria-label="Fermer" onClick={onClose}><Icon name="close" size={16} /></button>
        </div>

        {hist === null ? <p className="hint">Lecture de l'historique…</p> : !pts.length ? <p className="hint">Pas encore d'historique du cours.</p> : (
          <>
            <div className="fl-stats">
              <div><span className="dim small">Maintenant</span><b>{usd(w.last!.usd)}</b></div>
              <div><span className="dim small">Sur la période</span><b className={w.change === null ? "" : w.change >= 0 ? "pos" : "neg"}>{w.change === null ? "—" : `${signed(w.change, 1)} %`}</b></div>
              <div><span className="dim small">Plus bas</span><b>{usd(w.min!.usd)}</b><span className="dim small">{dayShort(w.min!.at)}</span></div>
              <div><span className="dim small">Plus haut</span><b>{usd(w.max!.usd)}</b><span className="dim small">{dayShort(w.max!.at)}</span></div>
            </div>
            <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img"
              aria-label={`Cours du FLOWER : de ${usd(w.first!.usd)} à ${usd(w.last!.usd)}`}>
              {ticks.map((v) => (
                <g key={v}>
                  <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
                  <text x={L - 8} y={y(v) + 3} textAnchor="end">{fmt(v, step < 0.001 ? 4 : 3)}</text>
                </g>
              ))}
              {xTicks.map((t, i) => <text key={i} x={x(t)} y={H - 10} textAnchor="middle">{dayShort(t)}</text>)}
              {pts.length > 1 ? (
                <>
                  <path d={`${path}L${x(pts.at(-1)!.at).toFixed(1)},${H - B}L${x(pts[0].at).toFixed(1)},${H - B}Z`} fill="var(--gold)" opacity=".1" />
                  <path d={path} fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinejoin="round" />
                </>
              ) : null}
              <circle cx={x(pts.at(-1)!.at)} cy={y(pts.at(-1)!.usd)} r="4.5" fill="var(--gold)" />
              <text x={x(pts.at(-1)!.at) + 9} y={y(pts.at(-1)!.usd) + 4} style={{ fill: "var(--gold)", fontWeight: 600, fontSize: 11 }}>{fmt(pts.at(-1)!.usd, 4)}</text>
              {hp ? (() => {
                const hx = x(hp.at), hy = y(hp.usd), bw = 206, left = hx + 14 + bw > W ? hx - 14 - bw : hx + 14;
                const prev = pts[hover! - 1];
                const d = prev ? (hp.usd / prev.usd - 1) * 100 : null;
                return (
                  <g pointerEvents="none">
                    <line x1={hx} x2={hx} y1={T} y2={H - B} stroke="var(--dim)" strokeDasharray="3 3" />
                    <circle cx={hx} cy={hy} r="5" fill="var(--gold)" />
                    <rect x={left} y={T} width={bw} height={d === null ? 44 : 61} rx="8" fill="var(--raise)" stroke="var(--line-strong)" />
                    <text x={left + 12} y={T + 18} className="yk-tip-title">{when(hp.at)}</text>
                    <text x={left + 12} y={T + 35} className="yk-tip-line">1 FLOWER = {usd(hp.usd)}</text>
                    {d !== null ? <text x={left + 12} y={T + 52} className={`yk-tip-line ${d > 0 ? "pos" : d < 0 ? "neg" : "dim"}`}>{signed(d, 2)} % depuis le relevé d'avant</text> : null}
                  </g>
                );
              })() : null}
              <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
            </svg>
            <p className="hint">Cours relevé par l'app à chaque lecture de la ferme (toutes les 6 h environ), depuis son installation.</p>
          </>
        )}
      </section>
    </div>
  );
}
