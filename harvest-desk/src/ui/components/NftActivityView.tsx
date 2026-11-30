import { Fragment, useMemo, useState } from "react";
import { floorNow, marketUrl, NFT_NAMES, collectionFor, type NftTrade } from "../../core/nftActivity";
import { MARKET_TAX } from "../../core/marketplace";
import type { Farm } from "../../core/farm";
import type { AppState, ManualNft } from "../../shared/types";
import { ItemImage } from "../ItemImage";
import { Icon } from "../icons";
import { fmt, nf } from "../format";
import { bridge } from "../useAppState";
import { usePersisted } from "../usePersisted";

const DAY = 86_400_000;
const PERIODS = [
  { k: "30", label: "30 jours", days: 30 },
  { k: "90", label: "3 mois", days: 90 },
  { k: "all", label: "Tout", days: Infinity },
] as const;

const fl = (v: number) => (Math.abs(v) >= 100 ? nf(v) : fmt(v)) + " FL";
const usd = (v: number) => (Math.abs(v) >= 100 ? nf(v) : fmt(v)) + " $";
const signedFl = (v: number) => (v < 0 ? "−" : "+") + fl(Math.abs(v));
/** "25 nov.", with the year only when it is not this year's. */
const date = (t: number) => new Date(t).toLocaleDateString("fr-FR", {
  day: "numeric", month: "short", ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: "2-digit" as const } : {}),
});
const time = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

const SHORT: Record<NftTrade["how"], string> = { offer: "ton offre", listing: "ton annonce", estimate: "estimé sur l'heure", unknown: "à corriger", manual: "saisi à la main" };
const HOW: Record<NftTrade["how"], string> = {
  offer: "Prix de ton offre",
  listing: "Prix de ton annonce",
  estimate: "FLOWER parti ou arrivé dans l'heure (estimation)",
  unknown: "Prix pas trouvé : corrige-le",
  manual: "Saisi à la main",
};

function owns(farm: Farm | undefined, t: NftTrade): boolean {
  if (!farm) return false;
  if (t.collection === "wearables") return (farm.wardrobe?.[t.item] ?? 0) > 0;
  if (t.collection === "buds") return !!farm.buds?.[t.item.replace(/^Bud #/, "")];
  return Number(farm.inventory?.[t.item] ?? 0) > 0;
}

const open = (url: string) => {
  const b = bridge();
  if (b) b.openExternal(url); else window.open(url, "_blank", "noopener");
};

/** "Activité NFT": every NFT bought or sold, its price then, and what it would sell for today. */
export function NftActivityView({ state, onAdd, onEdit, onRemove }: {
  state: AppState; onAdd: (t: ManualNft) => void; onEdit: (id: string, flower: number) => void; onRemove: (id: string) => void;
}) {
  const [period, setPeriod] = usePersisted<(typeof PERIODS)[number]["k"]>("nft.period", "90");
  const [openId, setOpenId] = useState<string | null>(null);
  const now = state.fetchedAt ? Date.parse(state.fetchedAt) : Date.now();
  const rate = state.market?.flowerUsd ?? 0;
  const days = PERIODS.find((p) => p.k === period)!.days;
  const all = state.nft ?? [];
  const list = useMemo(() => all.filter((t) => now - t.at <= days * DAY).sort((a, b) => b.at - a.at), [all, now, days]);
  const since = state.ledger.length ? Math.min(...state.ledger.map((e) => e.at)) : now;

  const unpriced = (side: NftTrade["side"]) => list.filter((t) => t.side === side && !t.flower).length;
  const bought = list.filter((t) => t.side === "buy" && t.flower);
  const sold = list.filter((t) => t.side === "sell" && t.flower);
  const sum = (l: NftTrade[], f: (t: NftTrade) => number) => l.reduce((a, t) => a + f(t), 0);
  const held = bought.filter((t) => owns(state.farm, t) && floorNow(t, state.market));
  const resale = sum(held, (t) => floorNow(t, state.market)! * (1 - MARKET_TAX) * t.qty);
  const missing = (side: NftTrade["side"]) => { const n = unpriced(side); return n ? ` · ${n} sans prix, non compté${n > 1 ? "s" : ""}` : ""; };
  const paidHeld = sum(held, (t) => t.flower!);
  const profile = state.farmId ? `https://sunflower-land.com/play/#/marketplace/profile/${state.farmId}/history` : "https://sunflower-land.com/play/#/marketplace";

  return (
    <>
      <div className="top2">
        <div className="seg" role="group" aria-label="Période">
          {PERIODS.map((p) => (
            <button key={p.k} className="btn" aria-pressed={period === p.k} onClick={() => setPeriod(p.k)}>{p.label}</button>
          ))}
        </div>
        <span className="dim small">Suivi depuis le {new Date(since).toLocaleDateString("fr-FR")}.</span>
      </div>

      <div className="kpis">
        <div className="kpi"><div className="l">Acheté</div>
          <div className="v neg">{fl(sum(bought, (t) => t.flower!))}<Usd v={sum(bought, (t) => t.flower! * (t.rate ?? rate))} /></div>
          <div className="d dim">{bought.length ? `${bought.length} achat${bought.length > 1 ? "s" : ""}, en $ au cours du jour${missing("buy")}` : unpriced("buy") ? `${unpriced("buy")} achat${unpriced("buy") > 1 ? "s" : ""} sans prix : clique pour corriger` : "Aucun achat sur la période"}</div></div>
        <div className="kpi"><div className="l">Vendu</div>
          <div className="v pos">{fl(sum(sold, (t) => t.net ?? t.flower!))}<Usd v={sum(sold, (t) => (t.net ?? t.flower!) * (t.rate ?? rate))} /></div>
          <div className="d dim">{sold.length ? `Reçu après la taxe de 10 %${missing("sell")}` : unpriced("sell") ? `${unpriced("sell")} vente${unpriced("sell") > 1 ? "s" : ""} sans prix : clique pour corriger` : "Aucune vente sur la période"}</div></div>
        <div className="kpi"><div className="l">Si tu revends tes achats</div>
          <div className={"v " + (resale - paidHeld >= 0 ? "gold" : "neg")}>{held.length ? signedFl(resale - paidHeld) : "—"}{held.length ? <Usd v={(resale - paidHeld) * rate} /> : null}</div>
          <div className="d dim">{held.length ? `${fl(resale)} au plancher, taxe déduite, contre ${fl(paidHeld)} payés` : "Rien d'acheté encore en ta possession"}</div></div>
      </div>

      <section className="card" aria-labelledby="h-nft">
        <h2 id="h-nft">Activité NFT</h2>
        <p className="hint">
          Clique sur une ligne pour ouvrir le NFT sur Sunflower Land ou corriger son prix. L'app voit tes échanges depuis qu'elle tourne ;
          pour les plus anciens, ajoute-les ci-dessous en t'aidant de <a href={profile} target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); open(profile); }}>ton historique dans le jeu</a>.
        </p>
        {list.length === 0 ? <p className="empty">Aucun achat ni vente de NFT sur cette période.</p> : (
          <div className="nfttbl-wrap">
            <table className="nfttbl">
              <thead>
                <tr><th>Date</th><th>NFT</th><th className="num">Prix</th><th className="num">En $ ce jour-là</th><th className="num">Plancher aujourd'hui</th><th className="num">Écart</th><th aria-label="Ouvrir" /></tr>
              </thead>
              <tbody>
                {list.map((t) => (
                  <Fragment key={t.id}>
                    <Row t={t} state={state} rate={rate} open={openId === t.id} onToggle={() => setOpenId(openId === t.id ? null : t.id)} />
                    {openId === t.id ? <Detail t={t} onEdit={onEdit} onRemove={onRemove} /> : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AddNft onAdd={onAdd} />
    </>
  );
}

const Usd = ({ v }: { v: number }) => <>{" "}<small className="usd">{"/ " + usd(v)}</small></>;

function Row({ t, state, rate, open: isOpen, onToggle }: { t: NftTrade; state: AppState; rate: number; open: boolean; onToggle: () => void }) {
  const url = marketUrl(t);
  const unit = floorNow(t, state.market);
  const floor = unit ? unit * t.qty : undefined;
  const paid = t.flower;
  // Buy: what selling it now at the floor would leave, minus what was paid. Sale: how the floor moved since.
  const gap = paid && floor ? (t.side === "buy" ? floor * (1 - MARKET_TAX) - paid : floor - paid) : undefined;
  const mine = t.side === "buy" && owns(state.farm, t);
  return (
    <tr className={"nftrow" + (isOpen ? " open" : "")} onClick={onToggle} tabIndex={0} aria-expanded={isOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}>
      <td title={t.after ? "L'app était fermée : l'échange a eu lieu entre ces deux relevés." : undefined}>
        {t.after ? (date(t.after) === date(t.at)
          ? <><b>{date(t.at)}</b><span>entre {time(t.after)} et {time(t.at)}</span></>
          : <><b>{date(t.after)} {time(t.after)}</b><span>au {date(t.at)} {time(t.at)}</span></>)
          : <><b>{date(t.at)}</b><span>{time(t.at)}</span></>}
      </td>
      <td>
        <div className="nftname">
          <ItemImage name={t.item} fallback="nft" size={28} />
          <div><b>{t.item}{t.qty > 1 ? ` ×${t.qty}` : ""}</b>
            <span><em className={"side " + t.side}>{t.side === "buy" ? "Achat" : "Vente"}</em>{mine ? " · dans ta ferme" : ""}</span></div>
        </div>
      </td>
      <td className="num" title={HOW[t.how]}>
        {paid ? <b>{t.how === "estimate" ? "≈ " : ""}{fl(paid)}</b> : <b className="dim">Prix ?</b>}
        <span>{paid && t.side === "sell" && t.net ? `reçu ${fl(t.net)}` : SHORT[t.how]}</span>
      </td>
      <td className="num">{paid && t.rate ? <><b>{usd((t.side === "sell" ? t.net ?? paid : paid) * t.rate)}</b><span>{t.rateGuess ? "cours approché" : `1 FL = ${fmt(t.rate, 4)} $`}</span></> : <span>—</span>}</td>
      <td className="num">{floor ? <><b>{fl(floor)}</b><span>{usd(floor * rate)}</span></> : <span>—</span>}</td>
      <td className="num">{gap !== undefined ? <><b className={gap >= 0 ? "pos" : "neg"}>{signedFl(gap)}</b><span>{t.side === "buy" ? "si tu revends" : gap >= 0 ? "a pris depuis" : "a baissé depuis"}</span></> : <span>—</span>}</td>
      <td>{url ? <button className="iconbtn sm" title="Ouvrir sur Sunflower Land" aria-label={`Ouvrir ${t.item} sur Sunflower Land`} onClick={(e) => { e.stopPropagation(); open(url); }}><Icon name="ext" size={15} /></button> : null}</td>
    </tr>
  );
}

function Detail({ t, onEdit, onRemove }: { t: NftTrade; onEdit: (id: string, flower: number) => void; onRemove: (id: string) => void }) {
  const [price, setPrice] = useState(t.flower ? String(t.flower) : "");
  const v = Number(price.replace(",", "."));
  const url = marketUrl(t);
  return (
    <tr className="nftdetail">
      <td colSpan={7}>
        <div className="nftdetail-in">
          {url ? <button className="btn primary" onClick={() => open(url)}><Icon name="ext" size={16} /> Ouvrir la page du NFT sur Sunflower Land</button> : null}
          <form className="nftedit" onSubmit={(e) => { e.preventDefault(); if (v > 0) onEdit(t.id, v); }}>
            <label htmlFor={`p-${t.id}`}>{t.side === "buy" ? "Prix payé" : "Prix de vente"} en FL</label>
            <input id={`p-${t.id}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
            <button className="btn" type="submit" disabled={!(v > 0) || v === t.flower}>Corriger</button>
          </form>
          <span className="dim small">{HOW[t.how]}{t.edited ? ", corrigé à la main" : ""}.</span>
          <span className="grow" />
          <button className="btn" onClick={() => onRemove(t.id)}>Retirer de la liste</button>
        </div>
      </td>
    </tr>
  );
}

function AddNft({ onAdd }: { onAdd: (t: ManualNft) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [side, setSide] = usePersisted<"buy" | "sell">("nft.side", "buy");
  const [item, setItem] = useState("");
  const [price, setPrice] = useState("");
  const [dollars, setDollars] = useState("");
  const [day, setDay] = useState(today);
  const flower = Number(price.replace(",", "."));
  const usdv = Number(dollars.replace(",", "."));
  const known = !!collectionFor(item.trim());
  const ok = known && flower > 0 && (!dollars || usdv > 0);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    onAdd({ at: Date.parse(day + "T12:00:00"), side, item: item.trim(), flower, ...(usdv > 0 ? { usd: usdv } : {}) });
    setItem(""); setPrice(""); setDollars("");
  };
  return (
    <section className="card" aria-labelledby="h-addnft">
      <h2 id="h-addnft">Ajouter un échange plus ancien</h2>
      <p className="hint">Sans valeur en $, l'app prend le cours du FLOWER relevé ce jour-là, ou celui d'aujourd'hui.</p>
      <form onSubmit={submit} className="nftadd">
        <div className="seg" role="group" aria-label="Sens">
          <button type="button" className="btn" aria-pressed={side === "buy"} onClick={() => setSide("buy")}>Achat</button>
          <button type="button" className="btn" aria-pressed={side === "sell"} onClick={() => setSide("sell")}>Vente</button>
        </div>
        <div className="field"><label htmlFor="n-item">NFT</label>
          <input id="n-item" list="nft-names" value={item} onChange={(e) => setItem(e.target.value)} placeholder="Lava Swimwear, Bud #2500…" maxLength={60} />
          {item.trim() && !known ? <small>Nom du jeu en anglais, ou « Bud #numéro ».</small> : null}
          <datalist id="nft-names">{NFT_NAMES.map((n) => <option key={n} value={n} />)}</datalist></div>
        <div className="row3">
          <div className="field"><label htmlFor="n-price">Prix en FL</label>
            <input id="n-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="5500" /></div>
          <div className="field"><label htmlFor="n-usd">Valeur en $ <span className="dim">(si connue)</span></label>
            <input id="n-usd" inputMode="decimal" value={dollars} onChange={(e) => setDollars(e.target.value)} placeholder="—" /></div>
          <div className="field"><label htmlFor="n-date">Date</label>
            <input id="n-date" type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} /></div>
        </div>
        <div className="actions"><button className="btn primary" type="submit" disabled={!ok}>Ajouter</button></div>
      </form>
    </section>
  );
}
