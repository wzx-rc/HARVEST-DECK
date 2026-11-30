import { useMemo } from "react";
import { pointsOf, shardsOf, tierProgress, type Plan, type SkillValue } from "../../core/skills";
import { GameItemIcon, SkillIcon, TreeIcon } from "../GameIcon";
import { MONTH, signed } from "../format";
import { usePersisted } from "../usePersisted";

export const TREE_FR: Record<string, string> = {
  Crops: "Cultures", "Fruit Patch": "Fruits", Trees: "Arbres", Animals: "Animaux", Greenhouse: "Serre",
  Mining: "Minage", Cave: "Grotte", Compost: "Compost", Cooking: "Cuisine", Fishing: "Pêche",
  "Bees & Flowers": "Abeilles et fleurs", Machinery: "Machines", Aging: "Vieillissement",
};
const treeFr = (t: string) => TREE_FR[t] ?? t;
const at = (v: SkillValue, r: number) => (r > 0 ? v.value[r - 1] : 0);

type Change = "keep" | "add" | "up" | "down" | "drop" | "none";
function change(now: number, aim: number): Change {
  if (now === aim) return now ? "keep" : "none";
  if (!now) return "add";
  if (!aim) return "drop";
  return aim > now ? "up" : "down";
}
const CHANGE_FR: Record<Change, string> = {
  keep: "Déjà comme il faut", add: "À prendre", up: "Rang à monter", down: "Rang à baisser", drop: "À retirer", none: "Pas dans l'arbre idéal",
};

/**
 * The ideal tree drawn like the game's skill book: every tree, its three tiers, each skill with
 * the rank the plan gives it, what changes from today, and the points and shards it all takes.
 */
export function SkillBook({ values, current, plan, earned, shardsTotal, crystals, rate, mode, setMode }: {
  values: SkillValue[]; current: Record<string, number>; plan: Plan; earned: number; shardsTotal: number; crystals: number;
  rate: number; mode: "topup" | "reset"; setMode: (m: "topup" | "reset") => void;
}) {
  const m = (f: number) => f * MONTH * rate;
  const trees = useMemo(() => {
    const names = [...new Set(values.map((v) => v.def.tree))];
    return names.map((tree) => {
      const rows = values.filter((v) => v.def.tree === tree);
      const ranks = Object.fromEntries(rows.map((v) => [v.def.name, plan.ranks[v.def.name] ?? 0]).filter(([, r]) => (r as number) > 0));
      const changes = rows.filter((v) => (current[v.def.name] ?? 0) !== (plan.ranks[v.def.name] ?? 0)).length;
      const gain = rows.reduce((a, v) => a + at(v, plan.ranks[v.def.name] ?? 0) - at(v, current[v.def.name] ?? 0), 0);
      return { tree, rows, points: pointsOf(ranks), changes, gain };
    });
  }, [values, plan, current]);
  const [treeSel, setTree] = usePersisted<string>("skills.book.tree", () => trees[0]?.tree ?? "");
  const shown = trees.find((t) => t.tree === treeSel) ?? trees[0];
  const [skillSel, setSkill] = usePersisted<string>("skills.book.skill", "");
  const sel = shown?.rows.find((v) => v.def.name === skillSel)
    ?? shown?.rows.find((v) => change(current[v.def.name] ?? 0, plan.ranks[v.def.name] ?? 0) !== "keep" && (plan.ranks[v.def.name] ?? 0) > 0)
    ?? shown?.rows[0];
  if (!shown) return null;
  const prog = tierProgress(plan.ranks, shown.tree);

  return (
    <section className="card book" aria-labelledby="h-book">
      <div className="top2">
        <h2 id="h-book">Arbre idéal</h2>
        <span className="spacer" />
        <div className="seg" role="group" aria-label="Plan">
          <button className="btn" aria-pressed={mode === "reset"} onClick={() => setMode("reset")}>Après un reset</button>
          <button className="btn" aria-pressed={mode === "topup"} onClick={() => setMode("topup")}>Sans reset</button>
        </div>
      </div>
      <div className="book-counters">
        <span className="ctr"><GameItemIcon name="Skill Point" size={20} fallback="skills" />
          <b>{plan.points}</b><span className="dim">/ {earned} points</span></span>
        <span className="ctr"><GameItemIcon name="Ascension Shard" size={20} fallback="iron" />
          <b>{plan.shards}</b><span className="dim">/ {shardsTotal} éclats ({crystals} cristaux minés)</span></span>
        <span className="ctr"><span className="dim">Rapporte</span><b className="gold">{signed(m(plan.value))} $</b><span className="dim">par mois</span></span>
      </div>
      <p className="hint">
        {mode === "reset"
          ? "L'arbre qui rapporte le plus avec tous tes points et tous tes éclats, en repartant de zéro après un reset."
          : "Ton arbre actuel, complété avec les points libres et les éclats qui te restent, sans rien retirer."}
        {" "}Le chiffre sur chaque skill est le rang conseillé. Clique un skill pour le détail.
      </p>

      <div className="book-body">
        <nav className="book-trees" aria-label="Arbres">
          {trees.map((t) => (
            <button key={t.tree} className="book-tree" aria-pressed={t.tree === shown.tree} onClick={() => setTree(t.tree)}>
              <span className="ico"><TreeIcon tree={t.tree} size={26} /></span>
              <span className="t"><b>{treeFr(t.tree)}</b><span>{t.points} pt{t.points > 1 ? "s" : ""}{t.changes ? ` · ${t.changes} changement${t.changes > 1 ? "s" : ""}` : ""}</span></span>
              {Math.abs(m(t.gain)) >= 0.5 ? <span className={"n " + (t.gain > 0 ? "pos" : "neg")}>{signed(m(t.gain), 0)} $</span> : null}
            </button>
          ))}
        </nav>

        <div className="book-page">
          {[1, 2, 3].map((tier) => {
            const rows = shown.rows.filter((v) => v.def.tier === tier);
            if (!rows.length) return null;
            const need = tier === 2 ? prog.t2 : tier === 3 ? prog.t3 : 0;
            const open = tier === 1 || prog.spent >= need;
            return (
              <div key={tier} className="book-tier">
                <h3>
                  <span className={"tier-badge" + (open ? "" : " locked")}>Palier {tier}</span>
                  {tier > 1 ? <span className="dim small">{Math.min(prog.spent, need)}/{need} points de base dans l'arbre pour l'ouvrir</span> : null}
                </h3>
                <div className="book-grid">
                  {rows.map((v) => {
                    const now = current[v.def.name] ?? 0, aim = plan.ranks[v.def.name] ?? 0, c = change(now, aim);
                    return (
                      <button key={v.def.name} className={`book-skill ${c}`} aria-pressed={sel?.def.name === v.def.name} onClick={() => setSkill(v.def.name)}
                        title={`${v.def.name} · ${CHANGE_FR[c]}`}>
                        <span className="frame">
                          <SkillIcon name={v.def.name} size={40} />
                          {aim > 0 ? <span className="rank">{aim}</span> : null}
                          {c === "add" || c === "up" ? <span className="mark up">+</span> : c === "drop" || c === "down" ? <span className="mark down">−</span> : null}
                          {v.def.power ? <span className="bolt" aria-label="power skill">⚡</span> : null}
                        </span>
                        <span className="nm">{v.def.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {sel ? <Detail v={sel} now={current[sel.def.name] ?? 0} aim={plan.ranks[sel.def.name] ?? 0} m={m} /> : null}
      </div>
      <div className="lg2 book-legend">
        <span><i className="sw-keep" />déjà comme il faut</span>
        <span><i className="sw-aim" />à prendre ou à monter (+)</span>
        <span><i className="sw-drop" />à retirer ou à baisser (−)</span>
        <span><i className="sw-off" />pas pris</span>
      </div>
    </section>
  );
}

function Detail({ v, now, aim, m }: { v: SkillValue; now: number; aim: number; m: (f: number) => number }) {
  const c = change(now, aim);
  const gain = at(v, aim) - at(v, now);
  return (
    <aside className="book-detail" aria-live="polite">
      <h3>{v.def.name}</h3>
      <span className="big"><SkillIcon name={v.def.name} size={56} /></span>
      <p className="small">{treeFr(v.def.tree)} · palier {v.def.tier}{v.def.power ? " · power skill" : ""}</p>
      {v.def.buff ? <p className="buff">{v.def.buff}</p> : null}
      {v.def.debuff ? <p className="debuff">{v.def.debuff}</p> : null}
      <p className={"verdict " + c}>{CHANGE_FR[c]}{c !== "none" && c !== "keep" ? ` : rang ${now} → ${aim}` : aim ? ` : rang ${aim}` : ""}</p>
      <table className="ranks">
        <thead><tr><th>Rang</th><th>Coût</th><th>$/mois</th></tr></thead>
        <tbody>
          {[...Array(v.def.maxLevel)].map((_, i) => {
            const r = i + 1;
            return (
              <tr key={r} className={(r === now ? "now " : "") + (r === aim ? "aim" : "")}>
                <td>{r}{r === now ? " ●" : ""}{r === aim ? " ◆" : ""}</td>
                <td>{pointsOf({ [v.def.name]: r })} pt{shardsOf({ [v.def.name]: r }) ? <> · {shardsOf({ [v.def.name]: r })} <GameItemIcon name="Ascension Shard" size={14} fallback="iron" /></> : null}</td>
                <td className="num">{v.how === "none" ? "—" : signed(m(v.value[i]), 1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {v.how === "none"
        ? <p className="small dim">Effet que l'app ne chiffre pas (pêche, cuisine, grotte…).</p>
        : c !== "keep" && c !== "none" ? <p className="small">Par rapport à aujourd'hui : <b className={gain >= 0 ? "pos" : "neg"}>{signed(m(gain))} $ par mois</b></p> : null}
      <p className="small dim">● ton rang · ◆ rang conseillé</p>
    </aside>
  );
}
