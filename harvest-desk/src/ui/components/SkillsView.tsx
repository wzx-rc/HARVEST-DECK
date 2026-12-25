import { useMemo } from "react";
import { farmRates } from "../../core/catchup";
import { riceGoal } from "../../core/combo";
import { gemCost } from "../../core/gems";
import { analyseSkills, pointsOf, shardsOf, type Plan, type SkillValue } from "../../core/skills";
import type { AppState } from "../../shared/types";
import { SkillIcon } from "../GameIcon";
import { SkillBook, TREE_FR } from "./SkillBook";
import { MONTH, fmt, signed, usd } from "../format";
import { usePersisted } from "../usePersisted";

const tree = (t: string) => TREE_FR[t] ?? t;
const DAY = 86_400_000;

interface Move { v: SkillValue; from: number; to: number; points: number; shards: number; gain: number }

const at = (v: SkillValue, r: number) => (r > 0 ? v.value[r - 1] : 0);

/** Skills whose rank differs between the current tree and a plan, best gain first. */
function movesTo(values: SkillValue[], from: Record<string, number>, plan: Plan): Move[] {
  const by = new Map(values.map((v) => [v.def.name, v]));
  return [...new Set([...Object.keys(from), ...Object.keys(plan.ranks)])]
    .filter((n) => (from[n] ?? 0) !== (plan.ranks[n] ?? 0) && by.has(n))
    .map((n) => {
      const v = by.get(n)!, a = from[n] ?? 0, b = plan.ranks[n] ?? 0;
      return { v, from: a, to: b, points: pointsOf({ [n]: b }) - pointsOf({ [n]: a }), shards: shardsOf({ [n]: b }) - shardsOf({ [n]: a }), gain: at(v, b) - at(v, a) };
    })
    .sort((x, y) => y.gain - x.gain);
}

/** Skill tree: what each skill brings on this farm and the tree that earns the most. */
export function SkillsView({ state }: { state: AppState }) {
  const farm = state.farm!, market = state.market!;
  const rate = market.flowerUsd;
  const [ahead, setAhead] = usePersisted("skills.crystalsAhead", 0);
  const a = useMemo(() => analyseSkills(farm, farmRates(state.snapshots, farm).rates, market, ahead), [farm, market, state.snapshots, ahead]);
  const [mode, setMode] = usePersisted<"topup" | "reset">("skills.mode", () => (a.topUp.value - a.current.value > 0.01 ? "topup" : "reset"));
  const now = state.fetchedAt ? Date.parse(state.fetchedAt) : Date.now();
  const free = Math.max(0, a.earned - a.used);
  const m = (f: number) => f * MONTH * rate;
  const rocket = useMemo(() => riceGoal(farm, farmRates(state.snapshots, farm).rates, market).rocket, [farm, market, state.snapshots]);
  const topGain = a.topUp.value - a.current.value;
  const resetGain = a.proposed.value - a.current.value;
  const resetExtra = a.proposed.value - a.topUp.value;
  const freeReset = a.reset.freeAt <= now;
  const freeDate = new Date(a.reset.freeAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const daysLeft = Math.ceil((a.reset.freeAt - now) / DAY);
  const moves = movesTo(a.values, a.current.ranks, mode === "topup" ? a.topUp : a.proposed);
  const plan = mode === "topup" ? a.topUp : a.proposed;
  const unvalued = a.values.filter((v) => v.how === "none" && v.current > 0).length;

  const waitLoss = m(resetExtra) * (daysLeft / 30.4);
  // Gems bought with FLOWER: pack price in $ minus 20 %, paid in FLOWER at today's rate.
  const gem = gemCost(a.reset.gems, rate);
  const gemText = `${a.reset.gems} gems (${fmt(gem.flower, 1)} FLOWER, ${usd(gem.usd)})`;
  const payback = m(resetExtra) > 0 ? gem.usd / m(resetExtra) : Infinity;
  const verdict = freeReset
    ? `Ton reset gratuit est disponible : l'arbre idéal rapporte ${usd(m(resetExtra))} de plus par mois.`
    : m(resetExtra) <= 0.01
      ? `Pas de reset à payer : l'arbre idéal ne rapporte rien de plus que ton arbre complété. Attends le reset gratuit du ${freeDate}.`
      : gem.usd < waitLoss
        ? `Paie le reset : ${gemText}, remboursés en ${payback < 1 ? `${Math.max(1, Math.round(payback * 30.4))} jours` : `${fmt(payback, 1)} mois`} par les ${usd(m(resetExtra))} de plus par mois. Attendre le reset gratuit du ${freeDate} te coûterait environ ${usd(waitLoss)}.`
        : `Attends le reset gratuit du ${freeDate} : d'ici là, l'arbre idéal ne rapporterait que ${usd(waitLoss)} de plus, moins que les ${gemText} du reset.`;

  // Where the Ascension Shards went: each rank-up owned, by gain per shard.
  const shardRows = a.values.flatMap((v) => [...Array(Math.max(0, v.current - 1))].map((_, i) => ({ v, rank: i + 2, gain: m(v.value[i + 1] - v.value[i]) / v.def.tier })))
    .sort((x, y) => y.gain - x.gain);
  const bestFree = a.values.flatMap((v) => [...Array(Math.max(0, v.def.maxLevel - Math.max(1, v.current)))].map((_, i) => {
    const r = Math.max(1, v.current) + i + 1;
    return { v, rank: r, gain: m(v.value[r - 1] - v.value[r - 2]) / v.def.tier };
  })).filter((x) => x.v.how !== "none" && !x.v.def.power && x.gain > 0.01).sort((x, y) => y.gain - x.gain).slice(0, 5);

  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <div className="l">Points de skill</div>
          <div className="v">{a.used} <small className="unit dim">/ {a.earned}</small></div>
          <div className="d">{free ? `${free} point${free > 1 ? "s" : ""} libre${free > 1 ? "s" : ""}` : "tout est dépensé"} · {a.shards.spent} éclats d'ascension dans les rangs</div>
        </div>
        <div className="kpi">
          <div className="l">Avec tes points libres, sans reset</div>
          <div className="v pos">+{usd(m(topGain))}<small className="unit dim"> /mois</small></div>
          <div className="d dim">{signed(topGain)} FLOWER par jour</div>
        </div>
        <div className="kpi">
          <div className="l">Arbre idéal après un reset</div>
          <div className="v gold">+{usd(m(resetGain))}<small className="unit dim"> /mois</small></div>
          <div className="d dim">{freeReset ? "reset gratuit disponible" : `reset gratuit le ${freeDate}, sinon ${a.reset.gems} gems ≈ ${usd(gemCost(a.reset.gems, rate).usd)}`}</div>
        </div>
      </div>

      {rocket ? (
        <div className="banner next-skill">
          <p>
            <b>Prochain skill : Rice Rocket {rocket.from} → 3</b> ({rocket.points} points et {rocket.shards} éclats), à prendre en même temps que le Turbo Sprout :
            {" "}<b className="pos">+{usd(m(rocket.perDay))}/mois</b> avec le combo Turbo Sprout + Pharaoh Gnome, contre +{usd(m(rocket.alone))}/mois sans.
            {" "}Garde ces points jusque-là. Ensuite, s'il en reste : Tough Tree rang 3.
          </p>
        </div>
      ) : null}
      <div className="banner"><p>{verdict}</p></div>

      <section className="card" aria-labelledby="h-moves">
        <div className="top2">
          <h2 id="h-moves">À choisir</h2>
          <span className="spacer" />
          <span className="dim small">{mode === "topup" ? "sans reset" : "après un reset"}</span>
        </div>
        <div className="skill-budget">
          <span className="pill"><b>{free}</b> point{free > 1 ? "s" : ""} libre{free > 1 ? "s" : ""}</span>
          <span className="pill"><b>{a.shards.held}</b> éclat{a.shards.held > 1 ? "s" : ""} en stock{a.shards.known ? "" : " (estimé)"}</span>
          <label className="pill field-inline">
            <span>Cristaux pas encore minés</span>
            <input type="number" min={0} max={50} value={ahead} onChange={(e) => setAhead(Math.max(0, Math.min(50, Math.floor(Number(e.target.value) || 0))))} />
            {ahead ? <span className="dim">= +{a.shards.ahead} éclats</span> : null}
          </label>
        </div>
        <p className="hint">
          {mode === "topup"
            ? `Où mettre tes ${free} points libres et tes éclats, sans rien retirer. Classé par gain : prends-les dans cet ordre.${ahead ? " Une fois les cristaux minés, remets la case à 0 : l'app lit alors tes éclats dans le jeu." : ""}`
            : "Ce que l'arbre idéal change par rapport au tien. Les skills que l'app ne sait pas chiffrer (pêche, cuisine, grotte, vieillissement…) restent comme ils sont."}
        </p>
        <ul className="moves">
          {moves.map((mv, i) => <MoveRow key={mv.v.def.name} mv={mv} rate={rate} rank={mode === "topup" ? i + 1 : undefined} />)}
          {moves.length === 0 ? <li className="empty">Ton arbre est déjà le meilleur pour ces points.</li> : null}
        </ul>
        <p className="foot">{plan.points} points sur {a.earned} · {plan.shards - a.shards.spent > 0 ? `${plan.shards - a.shards.spent} éclats utilisés · ` : ""}{signed(m(plan.value - a.current.value))} $ par mois par rapport à aujourd'hui.</p>
      </section>

      <SkillBook values={a.values} current={a.current.ranks} plan={plan} earned={a.earned} shardsTotal={a.shards.held + a.shards.spent}
        crystals={a.shards.mined / 3} rate={rate} mode={mode} setMode={setMode} />

        <section className="card stat" aria-labelledby="h-now">
          <h2 id="h-now">Ce que tes skills rapportent</h2>
          <p className="hint">Gain des skills chiffrés, comparé à ne pas les avoir.</p>
          <div className="big">{usd(m(a.current.value))} <small className="unit">par mois aujourd'hui</small></div>
          <div className="bars">
            {[["Aujourd'hui", a.current.value], ["Sans reset", a.topUp.value], ["Après reset", a.proposed.value]].map(([l, v]) => (
              <div className="br" key={l as string}>
                <span className="lb">{l}</span>
                <span className="tr"><b style={{ left: 0, width: `${(Math.max(0, v as number) / Math.max(a.proposed.value, a.topUp.value, 0.01)) * 100}%`, background: l === "Aujourd'hui" ? "var(--dim)" : l === "Sans reset" ? "var(--sheep)" : "var(--gold)" }} /></span>
                <span className="n">{usd(m(v as number))}</span>
              </div>
            ))}
          </div>
          <p className="foot">
            {mode === "reset"
              ? `L'arbre idéal part de zéro et ne garde aucun de tes skills actuels. Une fois les skills rentables pris, les points qui restent vont aux skills sans effet sur tes revenus (cuisine et pêche d'abord, pour l'XP)${a.earned - a.proposed.points > 0 ? ` ; ${a.earned - a.proposed.points} points restent libres` : ""}. Les power skills (Instant Growth, Greenhouse Guru, Barnyard Rouse, Tree Blitz) comptent un cycle complet gagné à chaque recharge.`
              : `${unvalued} de tes skills n'ont pas d'effet chiffrable sur tes revenus (pêche, cuisine, grotte, vieillissement…) : l'app les garde.`}
            {" "}Les skills de vitesse supposent que tu récoltes dès que c'est prêt.
          </p>
        </section>

      <section className="card" aria-labelledby="h-shards">
        <h2 id="h-shards">Tes éclats d'ascension</h2>
        <p className="hint">
          Chaque rang au-dessus de 1 coûte des éclats (1, 2 ou 3 selon le palier) en plus des points ; un cristal en donne 3, un reset les rend.
          {a.shards.known ? ` Il t'en reste ${a.shards.held}.` : ` ${a.shards.mined / 3} cristaux minés = ${a.shards.mined} éclats, ${a.shards.spent} placés : il ne t'en reste sans doute plus.`}
        </p>
        <div className="grid even">
          <div>
            <h3 className="sub">Où ils sont</h3>
            <ul className="sources">
              {shardRows.map((x) => (
                <li key={x.v.def.name + x.rank}>
                  <span className="dot" style={{ background: x.v.how === "none" ? "var(--dim)" : x.gain >= 3 ? "var(--sheep)" : x.gain >= 1.2 ? "var(--gold)" : "var(--loss)" }} />
                  <span className="t"><b>{x.v.def.name} rang {x.rank}</b>{" "}<span>{x.v.def.tier} éclat{x.v.def.tier > 1 ? "s" : ""}</span></span>
                  <span className="n">{x.v.how === "none" ? "non chiffré" : `${signed(x.gain)} $/mois par éclat`}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="sub">Où ils rapporteraient le plus</h3>
            <ul className="sources">
              {bestFree.map((x) => (
                <li key={x.v.def.name + x.rank}>
                  <span className="dot" style={{ background: "var(--sheep)" }} />
                  <span className="t"><b>{x.v.def.name} rang {x.rank}</b>{" "}<span>{x.v.def.tier} éclat{x.v.def.tier > 1 ? "s" : ""}</span></span>
                  <span className="n">{signed(x.gain)} $/mois par éclat</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="foot">Vert : bon placement. Rouge : rapporte peu par éclat, à déplacer au prochain reset. Gris : effet que l'app ne chiffre pas (bois, cuisine, ventes…), à juger toi-même.</p>
      </section>


      <p className="foot">
        Points : un par niveau, ascensions comprises. Prix d'un rang en plus : 1, 3 ou 6 points et 1, 2 ou 3 éclats selon le palier du skill, et chaque rang demande le palier suivant ouvert dans l'arbre.
        Un reset rend tous les points ; il est gratuit tous les 180 jours, sinon 200 gems, puis le double à chaque fois. Gems comptés au prix du pack de 2 800 payé en FLOWER (−20 %), au cours du FLOWER du jour. Gains au rythme mesuré de ta ferme, coins comptés 320 pour 1 FLOWER.
      </p>
    </>
  );
}

function MoveRow({ mv, rate, rank }: { mv: Move; rate: number; rank?: number }) {
  const { v, from, to, points, gain } = mv;
  const what = to === 0 ? "à retirer" : from === 0 ? (v.def.maxLevel > 1 ? `à prendre, rang ${to}` : "à prendre") : `rang ${from} → ${to}`;
  const pts = (points >= 0 ? `${points} pt${points > 1 ? "s" : ""}` : `rend ${-points} pts`) + (mv.shards ? (mv.shards > 0 ? ` · ${mv.shards} éclat${mv.shards > 1 ? "s" : ""}` : ` · rend ${-mv.shards} éclat${mv.shards < -1 ? "s" : ""}`) : "");
  const g = gain * MONTH * rate;
  return (
    <li className="move deal">
      <span className="chip"><SkillIcon name={v.def.name} size={26} /></span>
      <span className="t">
        <b>{rank ? <span className="rank-n">{rank}.</span> : null}{v.def.name} <span className={"tag" + (to === 0 ? " out" : "")}>{what}</span></b>
        <span>{tree(v.def.tree)} · {v.def.buff ?? ""}{v.def.debuff ? `, ${v.def.debuff}` : ""}</span>
      </span>
      <span className="g">
        <b className={g >= 0 ? "pos" : "neg"}>{signed(g)} $<small>/mois</small></b>
        <span>{pts}</span>
      </span>
    </li>
  );
}
