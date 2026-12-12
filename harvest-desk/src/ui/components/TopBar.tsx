import { useEffect, useState } from "react";
import { Icon } from "../icons";
import { fmt } from "../format";
import { FlowerChart } from "./FlowerChart";

interface Props { username?: string; farmId?: number; flowerUsd?: number; demo: boolean; busy: boolean; fetchedAt?: string; onRefresh?: () => void }

/** "il y a 4 min", or the time when it is older than an hour. */
function ago(iso?: string) {
  if (!iso) return "jamais";
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  return new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function TopBar({ title, username, farmId, flowerUsd, demo, busy, fetchedAt, onRefresh }: Props & { title?: string }) {
  const [, tick] = useState(0);
  const [chart, setChart] = useState(false);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  return (
    <div className="top">
      <div className="heading">
        <h1>{title || "Harvest Desk"}</h1>
        {farmId ? <span className="farm">Ferme de {username || "?"}, n° {farmId}</span> : null}
      </div>
      {demo ? <span className="demo">Données d'exemple</span> : null}
      <span className="spacer" />
      {flowerUsd ? (
        <button className="ticker ticker-btn" onClick={() => setChart(true)} title="Voir le cours du FLOWER">
          <Icon name="flower" size={16} />1 FLOWER = {fmt(flowerUsd, 3)} $<Icon name="trend" size={14} />
        </button>
      ) : null}
      {chart ? <FlowerChart today={flowerUsd} onClose={() => setChart(false)} /> : null}
      {onRefresh ? (
        <span className="update">
          <button className="btn primary big" aria-busy={busy} disabled={busy} onClick={onRefresh}
            title="Relit ta ferme et les prix du marketplace, puis recalcule tout">
            <Icon name="refresh" size={16} />{busy ? "Mise à jour…" : "Mettre à jour"}
          </button>
          <span className="dim small">{busy ? "ferme et prix du marché" : `Données ${ago(fetchedAt)}`}</span>
        </span>
      ) : null}
    </div>
  );
}
