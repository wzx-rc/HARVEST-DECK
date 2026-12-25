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
