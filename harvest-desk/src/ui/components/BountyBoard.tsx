import { useMemo } from "react";
import { boardSummary, isObsidian, type BountyLine } from "../../core/bounties";
import type { Market } from "../../core/engine";
import type { Farm } from "../../core/farm";
import { ItemImage } from "../ItemImage";
import { fmt, nf, usd } from "../format";

const fl = (v: number) => (Math.abs(v) >= 100 ? nf(v) : fmt(v)) + " FL";

/** This week's bounty board, priced: what you give, the tickets and coins it pays, and what one ticket costs that way. */
export function BountyBoard({ farm, market, now, skipObsidian, deliveryPerTicket }: {
  farm: Farm; market: Market; now: number; skipObsidian: boolean;
  /** FLOWER per ticket of the deliveries you do, to compare. */
  deliveryPerTicket: number;
}) {
  const b = useMemo(() => boardSummary(farm, market, now), [farm, market, now]);
  if (!b) return null;
  const rate = market.flowerUsd;
  const skip = (l: BountyLine) => skipObsidian && isObsidian(l.name);
  const megaCost = b.mega.cost - (skipObsidian ? b.obsidian.cost : 0);
  const megaTickets = b.mega.tickets - (skipObsidian ? b.obsidian.tickets : 0) + (skipObsidian ? 0 : b.bonus);
  const perTicket = megaTickets ? megaCost / megaTickets : 0;
  const animalNet = b.animals.back - b.animals.cost;
  const mega = b.lines.filter((l) => !l.animal), animals = b.lines.filter((l) => l.animal);
  const row = (l: BountyLine) => (
    <tr key={l.name} className={skip(l) ? "off" : ""}>
      <td><span className="bname"><ItemImage name={l.name} fallback={l.animal ? "sheep" : "ticket"} size={26} /><b>{l.name}</b>{l.count > 1 ? <small> ×{l.count}</small> : null}</span></td>
      <td className="num">{l.unknown ? <span className="dim">prix inconnu</span> : <>{fl(l.cost)}{l.estimated ? "*" : ""}</>}</td>
      <td className="num">{l.tickets ? nf(l.tickets) : <span className="dim">–</span>}</td>
      <td className="num">{l.back ? <span className="pos">+{fl(l.back)}</span> : <span className="dim">–</span>}</td>
    </tr>
  );

  return (
    <section className="card" aria-labelledby="h-board">
      <h2 id="h-board">Mega Bounty Board de la semaine</h2>
      <p className="hint">
        Ce que tu donnes au tableau, au prix du marché d'aujourd'hui, et ce qu'il rapporte. Les {b.ticket} comptent ta panoplie Duende (+1 par pièce et par bounty).
        {skipObsidian ? " Sans les Obsidian, le bonus de la semaine n'est pas pris : il demande tout le tableau." : ""}
      </p>

      <div className="board-sum">
        <div><span className="dim small">Coût par semaine</span><b className="gold">{fl(megaCost)}</b><small className="usd">{usd(megaCost * rate)}</small></div>
        <div><span className="dim small">{b.ticket} par semaine</span><b>{nf(megaTickets)}</b><small className="dim">{skipObsidian || !b.bonus ? "sans bonus" : `dont ${b.bonus} de bonus`}</small></div>
        <div><span className="dim small">Prix d'un {b.ticket}</span><b className={perTicket <= deliveryPerTicket ? "pos" : "neg"}>{fmt(perTicket * rate, 3)} $</b>
          <small className="dim">livraisons : {fmt(deliveryPerTicket * rate, 3)} $</small></div>
        {skipObsidian ? null : (
          <div><span className="dim small">Les {b.obsidian.count} Obsidian</span><b>{fl(b.obsidian.cost)}</b>
            <small className="dim">{nf(b.obsidian.tickets + b.bonus)} {b.ticket} avec le bonus, {fl(b.obsidianCost)} pièce</small></div>
        )}
      </div>

      <div className="nfttbl-wrap">
        <table className="nfttbl board">
          <thead><tr><th>Bounty</th><th className="num">Coût</th><th className="num">{b.ticket}</th><th className="num">Rend</th></tr></thead>
          <tbody>
            {mega.map(row)}
            {!skipObsidian && b.bonus ? <tr><td><span className="bname"><ItemImage name={b.ticket} fallback="ticket" size={26} /><b>Bonus du tableau complet</b></span></td><td className="num"><span className="dim">–</span></td><td className="num">{nf(b.bonus)}</td><td className="num"><span className="dim">–</span></td></tr> : null}
            <tr className="sub"><td colSpan={4}>Animaux, hors Mega Bounty Board : {nf(b.animals.tickets)} {b.ticket}, {animalNet >= 0 ? "+" : "−"}{fl(Math.abs(animalNet))} net en coins et gems</td></tr>
            {animals.map(row)}
          </tbody>
        </table>
      </div>

      <p className="foot">
        Obsidian au coût d'une Lava Pit divisé par ce qu'elle donne (elle ne se vend qu'une fois par semaine), fruits géants au prix du shop,
        poupées au prix de leur recette, animaux au prix d'un nouveau (sa nourriture est déjà dans le Dashboard). Coins au taux de la banque, gems au prix où tu les achètes.
        {b.unknown.length ? ` Sans prix, comptés 0 : ${b.unknown.join(", ")}.` : ""} Une * signale un coût en partie estimé.
      </p>
    </section>
  );
}
