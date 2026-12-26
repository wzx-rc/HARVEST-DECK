import { useEffect, useState } from "react";
import { Icon } from "../icons";

export type View = "revenue" | "prices" | "timers" | "value" | "procs" | "market" | "deliveries" | "skills" | "xp" | "shrines" | "inferno" | "ledger" | "nft" | "global" | "yakamon" | "settings";

export const VIEWS: { v: View; label: string; icon: string }[] = [
  { v: "revenue", label: "Dashboard", icon: "revenue" },
  { v: "prices", label: "Prix des ressources", icon: "trend" },
  { v: "timers", label: "Minuteurs", icon: "timers" },
  { v: "value", label: "Valeur de la ferme", icon: "coins" },
  { v: "procs", label: "Pops Money Tree", icon: "wood" },
  { v: "market", label: "Marketplace", icon: "market" },
  { v: "deliveries", label: "Livraisons", icon: "delivery" },
  { v: "skills", label: "Skills", icon: "skills" },
  { v: "xp", label: "XP", icon: "xp" },
  { v: "shrines", label: "Shrines", icon: "lightning" },
  { v: "inferno", label: "Inferno", icon: "crim" },
  { v: "ledger", label: "Gains", icon: "ledger" },
  { v: "nft", label: "Activité NFT", icon: "nft" },
  { v: "global", label: "Data Global", icon: "trend" },
  { v: "yakamon", label: "Yakamon", icon: "image" },
];

export const viewLabel = (v: View) => (v === "settings" ? "Réglages" : VIEWS.find((m) => m.v === v)?.label ?? "");

/**
 * Windows 11 style navigation pane: icon + label, the active item marked by a short accent bar.
 * Collapses to icons only on narrow windows (CSS).
 */
export function Rail({ view, onView }: { view: View; onView: (v: View) => void }) {
  const item = (v: View, label: string, icon: string) => (
    <button key={v} className="nav-item" aria-current={view === v} title={label} onClick={() => onView(v)}>
      <Icon name={icon} /><span>{label}</span>
    </button>
  );
  return (
    <nav className="rail" aria-label="Navigation">
      <div className="mark" aria-hidden="true"><Icon name="logo" size={18} /></div>
      {VIEWS.map((m) => item(m.v, m.label, m.icon))}
      <span className="grow" />
      {item("settings", "Réglages", "settings")}
    </nav>
  );
}

/** The tabs under the thumb on a phone; the others are behind "Plus". */
const PINNED: { v: View; label: string }[] = [
  { v: "revenue", label: "Dashboard" }, { v: "timers", label: "Minuteurs" }, { v: "market", label: "Marché" }, { v: "deliveries", label: "Livraisons" },
];

/** Bottom bar for phones (shown by CSS on narrow screens of the iOS app). */
export function PhoneNav({ view, onView }: { view: View; onView: (v: View) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [view]);
  const go = (v: View) => { setOpen(false); onView(v); };
  const all = [...VIEWS, { v: "settings" as View, label: "Réglages", icon: "settings" }];
  const pinned = PINNED.some((p) => p.v === view);
  return (
    <>
      {open ? (
        <div className="pn-back" onClick={() => setOpen(false)}>
          <div className="pn-sheet" role="dialog" aria-modal="true" aria-label="Tous les onglets" onClick={(e) => e.stopPropagation()}>
            {all.map((m) => (
              <button key={m.v} aria-current={view === m.v} onClick={() => go(m.v)}><Icon name={m.icon} size={20} /><span>{m.label}</span></button>
            ))}
          </div>
        </div>
      ) : null}
      <nav className="pn" aria-label="Navigation">
        {PINNED.map((p) => (
          <button key={p.v} aria-current={!open && view === p.v} onClick={() => go(p.v)}>
            <Icon name={VIEWS.find((m) => m.v === p.v)!.icon} size={22} /><span>{p.label}</span>
          </button>
        ))}
        <button aria-current={open || !pinned} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" /></svg>
          <span>Plus</span>
        </button>
      </nav>
    </>
  );
}
