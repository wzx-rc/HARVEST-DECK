import { useMemo } from "react";
import {
  activeBoosts, ascensionLevel, boostOffers, buildingCombo, byXpPerFlower, recipes, stockXp, type Recipe,
} from "../../core/xp";
import { FarmView } from "../../core/farm";
import type { AppState } from "../../shared/types";
import { ItemImage } from "../ItemImage";
import { fmt, usd } from "../format";

const BUILDING_FR: Record<string, string> = {
  "Fire Pit": "Feu de camp", Kitchen: "Cuisine", Bakery: "Boulangerie", Deli: "Deli", "Smoothie Shack": "Smoothie Shack",
};
const k = (v: number) => (v >= 1e6 ? `${fmt(v / 1e6, 2)} M` : v >= 1e4 ? `${fmt(v / 1e3, 0)} k` : fmt(v, 0));
const hours = (s: number) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : `${fmt(s / 3600, s < 36_000 ? 1 : 0)} h`);
const fl = (v: number) => fmt(v, v >= 10 ? 1 : v >= 1 ? 2 : 3);
const ing = (r: Recipe) => Object.entries(r.ing).map(([i, q]) => `${q} ${i}`).join(", ");

/**
 * "XP": where the Bumpkin level stands, the food that gives the most XP for the FLOWER spent,
 * one recipe per building to cook non-stop, and the XP boosts still missing.
 */
export function XpView({ state }: { state: AppState }) {
  const farm = state.farm!, market = state.market!;
  const now = state.fetchedAt ? Date.parse(state.fetchedAt) : Date.now();
  const rate = market.flowerUsd;
  const d = useMemo(() => {
    const v = new FarmView(farm);
    const asc = Number((farm as any).island?.ascensionLevel ?? 0);
    const exp = Number(farm.bumpkin?.experience ?? 0);
    const level = asc >= 1 ? ascensionLevel(exp, asc) : null;
    const rs = recipes(farm, market, now);
    const ranked = byXpPerFlower(rs);
    const best = ranked[0];
    const combo = buildingCombo(rs);
    const boosts = activeBoosts(farm, now);
    const offers = boostOffers(farm, market, now, best).filter((o) => !o.owned && o.gain > 0.001);
    const own = rs.filter((r) => !r.xpPerFlower && r.missing.every((m) => v.inventory(m) > 0)).sort((a, b) => b.xp - a.xp).slice(0, 6)
      .map((r) => ({ r, stock: r.missing.map((m) => `${fmt(v.inventory(m), 0)} ${m}`).join(", ") }));
    const stock = stockXp(farm, now);
    return { level, ranked, best, combo, boosts, offers, own, v, stock };
  }, [farm, market, now]);

  const { level, ranked, best, combo, boosts, offers, own, stock } = d;
  const levelFl = level && best?.xpPerFlower ? level.toNext / best.xpPerFlower : undefined;
  const fullLevelFl = level && best?.xpPerFlower ? level.span / best.xpPerFlower : undefined;
  const xpDay = combo.reduce((a, p) => a + p.xpPerDay, 0), flDay = combo.reduce((a, p) => a + p.flowerPerDay, 0);
  const pet = boosts.faction;

  return (
    <>
      <div className="kpis four">
        <div className="kpi">
          <div className="l">Niveau</div>
          <div className="v">{level ? <>{level.level}<small className="unit dim"> · ascension {level.ascension}</small></> : "—"}</div>
          {level ? (
            <div className="d dim">
              <span className="xp-bar" aria-hidden><i style={{ width: `${Math.min(100, (level.progress / level.span) * 100)}%` }} /></span>
              {k(level.progress)} / {k(level.span)} XP
            </div>
          ) : null}
        </div>
        <div className="kpi">
          <div className="l">Pour le niveau suivant</div>
          <div className="v">{level ? k(level.toNext) : "—"}<small className="unit dim"> XP</small></div>
          <div className="d dim">puis {level?.next[1] ? k(level.next[1]) : "—"} XP pour le suivant (+3 % par niveau)</div>
        </div>
        <div className="kpi">
          <div className="l">Si tu manges tout ton stock</div>
          <div className="v pos">{stock.reach ? <>niveau {stock.reach.level}<small className="unit dim"> {stock.reach.level > (level?.level ?? 0) ? `(+${stock.reach.level - level!.level})` : ""}</small></> : "—"}</div>
          <div className="d dim">
            {stock.foods ? `${fmt(stock.foods, 0)} plats = ${k(stock.xp)} XP avec tes boosts${stock.reach ? `, puis ${k(stock.reach.toNext)} XP pour le niveau ${stock.reach.level + 1}` : ""}. Surtout : ${stock.top.map((t) => `${fmt(t.count, 0)} ${t.name}`).join(", ")}` : "pas de plat cuisiné en stock"}
          </div>
        </div>
        <div className="kpi">
          <div className="l">Coût en nourriture</div>
          <div className="v gold">{levelFl !== undefined ? <>{fl(levelFl)}<small className="unit dim"> FL</small></> : "—"}</div>
          <div className="d dim">{levelFl !== undefined ? `≈ ${usd(levelFl * rate)} avec ${best!.name} · un niveau entier ≈ ${fl(fullLevelFl!)} FL` : "pas de recette au prix du marché"}</div>
        </div>
      </div>

      <div className="banner">
        <p>
          Tes boosts XP actifs : {boosts.list.map((b) => b.name).join(", ") || "aucun"}
          {pet.mul > 1 ? `, et le pet de faction ×${fmt(pet.mul, 1)} cette semaine (série de ${pet.streak})` : ""}.
          {pet.goal ? ` Objectif de la semaine du pet : ${k(pet.total ?? 0)} / ${k(pet.goal)} XP${pet.reached ? ", atteint" : ", pas encore atteint : sans lui la série retombe et le bonus aussi"}.` : ""}
        </p>
      </div>

      <section className="card" aria-labelledby="h-xp-combo">
        <div className="top2">
          <h2 id="h-xp-combo">Combo conseillé : une recette par bâtiment</h2>
          <span className="spacer" />
          <span className="dim small">{k(xpDay)} XP/jour · {fl(flDay)} FL/jour{level ? ` · niveau suivant en ${fmt(level.toNext / Math.max(xpDay, 1), 1)} jour` : ""}</span>
        </div>
        <p className="hint">
          Dans chaque bâtiment, la recette qui donne le plus d'XP par jour parmi celles qui restent rentables en XP par FL.
          Cuisson relancée dès qu'elle est prête, temps avec tes skills (avec huile pour Swift Sizzle, Turbo Fry et Fry Frenzy){d.v.skill("Double Nom") ? ", Double Nom compté (2 plats par cuisson pour 2× les ingrédients)" : ""}.
        </p>
        <ul className="sources xp-list">
          {combo.map((p) => (
            <li key={p.building}>
              <ItemImage name={p.recipe.name} fallback="skills" size={26} />
              <span className="t"><b>{p.recipe.name}</b> <span className="dim">{BUILDING_FR[p.building] ?? p.building} · {hours(p.recipe.sec)} · {ing(p.recipe)}</span></span>
              <span className="n"><b>{k(p.recipe.xp)} XP</b> <span className="dim">· {k(p.xpPerDay)} XP/j · {fl(p.flowerPerDay)} FL/j</span></span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card" aria-labelledby="h-xp-best">
        <h2 id="h-xp-best">Meilleures recettes en XP par FL</h2>
        <p className="hint">XP avec tes boosts, coût des ingrédients au prix du marché (dernière vente), y compris ce que tu produis toi-même : c'est ce que tu ne vends pas.</p>
        <div className="nfttbl-wrap">
          <table className="nfttbl xptbl">
            <thead><tr><th>Recette</th><th>Bâtiment</th><th className="num">XP</th><th className="num">Coût</th><th className="num">XP par FL</th><th className="num">Cuisson</th></tr></thead>
            <tbody>
              {ranked.slice(0, 15).map((r) => (
                <tr key={r.name}>
                  <td><span className="xp-name"><ItemImage name={r.name} fallback="skills" size={22} /><span><strong>{r.name}</strong><small className="dim"> {ing(r)}</small></span></span></td>
                  <td className="dim">{BUILDING_FR[r.building] ?? r.building}</td>
                  <td className="num">{k(r.xp)}</td>
                  <td className="num">{fl(r.cost!)} FL</td>
                  <td className="num"><b>{k(r.xpPerFlower!)}</b></td>
                  <td className="num dim">{hours(r.sec)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {own.length ? (
        <section className="card" aria-labelledby="h-xp-own">
          <h2 id="h-xp-own">Avec tes stocks (sans prix au marché)</h2>
          <p className="hint">Ces ingrédients ne se vendent pas au marketplace : les cuisiner ne coûte que ce que tu as déjà.</p>
          <ul className="sources xp-list">
            {own.map(({ r, stock }) => (
              <li key={r.name}>
                <ItemImage name={r.name} fallback="skills" size={26} />
                <span className="t"><b>{r.name}</b> <span className="dim">{BUILDING_FR[r.building] ?? r.building} · {ing(r)} · en stock : {stock}</span></span>
                <span className="n"><b>{k(r.xp)} XP</b></span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {offers.length && best ? (
        <section className="card" aria-labelledby="h-xp-boosts">
          <h2 id="h-xp-boosts">Boosts XP qui te manquent</h2>
          <p className="hint">Gain sur {best.name}, et FL de nourriture économisés par niveau (≈ {fl(fullLevelFl ?? 0)} FL par niveau aujourd'hui).</p>
          <ul className="sources xp-list">
            {offers.sort((a, b) => b.gain - a.gain).map((o) => {
              const saved = (fullLevelFl ?? 0) * (1 - 1 / (1 + o.gain));
              return (
                <li key={o.boost.name}>
                  <ItemImage name={o.boost.name} fallback={o.boost.kind === "skill" ? "skills" : "nft"} size={26} />
                  <span className="t"><b>{o.boost.name}</b> <span className="dim">{o.boost.kind === "skill" ? "skill" : o.boost.kind === "wearable" ? "wearable" : "collectible"} · {o.boost.what}{o.price ? ` · ${fl(o.price)} FL` : o.boost.kind === "skill" ? " · 1 point" : " · pas en vente"}</span></span>
                  <span className="n"><b className="pos">+{fmt(o.gain * 100, 0)} % XP</b> <span className="dim">· −{fl(saved)} FL/niveau{o.price && saved > 0 ? ` · remboursé en ${fmt(o.price / saved, 0)} niveaux` : ""}</span></span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}
