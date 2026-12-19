import { useMemo, useState } from "react";
import type { NpcSummary } from "../../core/deliveries";
import type { Farm } from "../../core/farm";
import { ticketPace, ticketPlan, ticketsSpent, verdict, type Source } from "../../core/tickets";
import type { Snapshot } from "../../shared/types";
import { Icon } from "../icons";
import { ItemImage } from "../ItemImage";
import { nf, npcName, usd } from "../format";

const read = (k: string, d: number) => { try { const v = Number(localStorage.getItem(k)); return v > 0 ? v : d; } catch { return d; } };
const write = (k: string, v: number) => { try { localStorage.setItem(k, String(v)); } catch { /* private window */ } };

/** Chapter shop goals, priced in tickets (Duende Hat 9 000, Duende Monument 4 000). */
const GOALS = [
  { total: 9000, title: "Duende Hat", detail: "×0,9 pousse des parcelles et des fruits", items: [{ name: "Duende Hat", fallback: "wheat" }] },
  { total: 13000, title: "Duende Hat + Duende Monument", detail: "+ ×0,9 ressources et temps des agrandissements", items: [{ name: "Duende Hat", fallback: "wheat" }, { name: "Duende Monument", fallback: "ticket" }] },
  { total: 18000, title: "2 objets à 9 000", detail: "Duende Hat et un autre objet à 9 000", items: [{ name: "Duende Hat", fallback: "wheat" }, { name: "", fallback: "ticket" }] },
];

const COLOR: Record<Source["id"], string> = { deliveries: "var(--gold)", bounties: "var(--sheep)", chores: "var(--sky)", track: "var(--glass)", extra: "var(--loss)" };

/**
 * Can the chapter goal (Duende Hat, Hat + Monument, or two 9000-ticket items) be reached before the end with the deliveries
 * ticked above, and which of the others would it take?
 */
export function TicketGoal({ farm, now, npcs, rate, off, skipObsidian, setSkipObsidian, chores70, setChores70, snapshots }: {
  farm: Farm; now: number; npcs: NpcSummary[]; rate: number; off: Set<string>; snapshots: Snapshot[];
  skipObsidian: boolean; setSkipObsidian: (v: boolean) => void; chores70: boolean; setChores70: (v: boolean) => void;
}) {
  const plan = useMemo(() => ticketPlan(farm, now, off, { skipObsidian, choresDone: chores70 ? 0.7 : 1 }), [farm, now, off, skipObsidian, chores70]);
  const key = plan ? `hd.tickets.${plan.chapter.name}` : "";
  const spent = plan ? ticketsSpent(farm, plan.chapter.name) : { total: 0, items: [] };
  // The game counts tickets collected, not those left: shop purchases come off (chores and track are not in the counter).
  const guess = plan ? Math.max(0, plan.seen - spent.total) : 0;
  const [owned, setOwned] = useState(() => (plan ? read(key + ".owned.v2", guess) : 0));
  const [goal, setGoal] = useState(() => (plan ? read(key + ".goal.v2", 9000) : 9000));
  const pace = useMemo(() => (plan ? ticketPace(snapshots, plan.ticket, now, 7) : null), [snapshots, plan, now]);
  if (!plan) return null;
  const costPer = Object.fromEntries(npcs.filter((n) => n.tickets > 0).map((n) => [n.npc, n.cost / n.tickets]));
  const v = verdict(plan, owned, goal, costPer);
  const costOf = (pick: (n: NpcSummary) => boolean) => npcs.filter(pick).reduce((a, n) => a + n.cost, 0) * plan.chapter.ticketDaysLeft;
  const costChosen = costOf((n) => !off.has(n.npc)), costAdd = costOf((n) => v.toAdd.includes(n.npc));
  const costRest = costOf((n) => off.has(n.npc));
  const names = (l: string[]) => l.map(npcName).join(", ").replace(/, ([^,]*)$/, " et $1");
  const skipped = plan.extras.length > 0;
  const shortDays = Math.ceil(v.missing / Math.max(1, plan.perDay));
  const tone = v.verdict === "easy" ? "pos" : v.verdict === "tight" ? "gold" : "neg";
  const title = {
    easy: skipped ? "Jouable avec ta sélection" : "Jouable",
    tight: skipped ? "Jouable avec ta sélection, sans rater un jour" : "Jouable, sans rater un jour",
    add: `Il faut ajouter ${names(v.toAdd)}`,
    no: "Chaud, même avec toutes les livraisons",
  }[v.verdict];
  const scale = Math.max(goal, owned + v.withAll);
  const parts = [{ id: "owned", label: "Déjà à toi", total: owned, color: "var(--dim)" },
    ...plan.sources.filter((s) => s.total > 0).map((s) => ({ id: s.id, label: s.label, total: s.total, color: COLOR[s.id] }))];

  return (
    <section className="card" aria-labelledby="h-goal">
      <div className="top2">
        <h2 id="h-goal"><Icon name="ticket" size={18} /> Objectif {plan.ticket}</h2>
        <span className="spacer" />
      </div>
      <div className="goals" role="group" aria-label="Objectif">
        {GOALS.map((g) => {
          const gv = verdict(plan, owned, g.total, costPer);
          const ok = gv.verdict === "easy" || gv.verdict === "tight";
          return (
            <button key={g.total} className="goal-tile" aria-pressed={goal === g.total} onClick={() => { setGoal(g.total); write(key + ".goal.v2", g.total); }}>
              <span className="pics">{g.items.map((it, i) => <ItemImage key={i} name={it.name} fallback={it.fallback} size={34} />)}</span>
              <span className="t"><b>{g.title}</b><span>{nf(g.total)} {plan.ticket} · {g.detail}</span></span>
              <span className={"badge " + (ok ? "pos" : gv.verdict === "add" ? "gold" : "neg")}>
                {ok ? (skipped ? "possible avec ta sélection" : "possible") : gv.verdict === "add" ? `avec ${names(gv.toAdd)}` : "hors de portée"}
              </span>
            </button>
          );
        })}
      </div>
      <p className="hint">
        Ce que tu peux encore gagner d'ici la fin du chapitre ({nf(plan.daysLeft)} jours), en faisant chaque jour les livraisons cochées au-dessus
        et chaque semaine le tableau de bounties et les chores.
      </p>
      <div className="opts" role="group" aria-label="Options">
        <label className="opt"><input type="checkbox" checked={skipObsidian} onChange={(e) => setSkipObsidian(e.target.checked)} />
          <span><b>Sans les 3 Obsidian ni le bonus</b> les bounties Obsidian ne sont pas faites, donc pas de bonus de tableau complet</span></label>
        <label className="opt"><input type="checkbox" checked={chores70} onChange={(e) => setChores70(e.target.checked)} />
          <span><b>30 % des Weekly Chores pas faites</b> seules 70 % des chores de chaque semaine comptent</span></label>
      </div>

      <div className="goal">
        <div>
          <div className={"big " + tone}>{title}</div>
          <p className="small">
            {skipped ? "Avec ta sélection" : "Avec toutes les livraisons"} : <b>{nf(owned + v.without)}</b> sur {nf(goal)}
            {v.missing > 0 ? <>, il manque <b className="neg">{nf(v.missing)}</b> (environ {shortDays} jours de livraisons de plus)</> : <>, marge de <b className="pos">{nf(owned + v.without - goal)}</b></>}.
            {skipped ? <>
              <br />Avec toutes les livraisons, {names(plan.extras.map((x) => x.npc))} compris : <b>{nf(owned + v.withAll)}</b>
              {owned + v.withAll < goal ? <>, il manque encore <b className="neg">{nf(goal - owned - v.withAll)}</b></> : null}.
            </> : null}
          </p>
        </div>
        <label className="field owned">
          <span>{plan.ticket} que tu as</span>
          <input type="number" min={0} value={owned} onChange={(e) => { const n = Math.max(0, Math.floor(Number(e.target.value) || 0)); setOwned(n); write(key + ".owned.v2", n); }} />
          <small>
            L'API ne donne pas ce nombre : corrige-le avec celui du jeu.
            {spent.total ? ` Estimation : ${nf(plan.seen)} gagnés en livraisons et bounties − ${nf(spent.total)} dépensés (${spent.items.map((x) => x.name).join(", ")}).` : ""}
          </small>
        </label>
      </div>

      {pace ? (() => {
        const chores = plan.sources.find((s) => s.id === "chores")!.total / Math.max(1, plan.daysLeft);
        const perDay = pace.perDay + chores;
        const need = Math.max(0, goal - owned);
        const end = owned + perDay * plan.daysLeft;
        const at = now + (need / Math.max(0.01, perDay)) * 86_400_000;
        const margin = (plan.chapter.end - at) / 86_400_000;
        const tone2 = need === 0 ? "pos" : margin >= 7 ? "pos" : margin >= 0 ? "gold" : "neg";
        const when = new Date(at).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
        return (
          <div className="pace" aria-label="Ton rythme">
            <div><span className="dim small">Ton rythme réel ({nf(pace.days)} derniers jours)</span><b>{nf(pace.perDay)} par jour</b>
              <span className="dim small">livraisons et bounties, + {nf(chores)} de chores</span></div>
            <div><span className="dim small">À ce rythme, fin du chapitre</span><b className={end >= goal ? "pos" : "neg"}>{nf(end)}</b>
              <span className="dim small">sur {nf(goal)} visés</span></div>
            <div><span className="dim small">{nf(goal)} atteints</span><b className={tone2}>{need === 0 ? "déjà" : margin < 0 ? "trop tard" : `vers le ${when}`}</b>
              <span className="dim small">{need === 0 ? "objectif atteint" : margin < 0 ? `il manquerait ${nf(goal - end)}` : `${nf(margin)} jours avant la fin`}</span></div>
            <div><span className="dim small">Il faut tenir</span><b>{nf(Math.max(0, need / Math.max(1, plan.daysLeft) - chores))} par jour</b>
              <span className="dim small">hors chores, d'ici la fin</span></div>
          </div>
        );
      })() : null}

      <div className="stack" role="img" aria-label={`${nf(owned + v.withAll)} ${plan.ticket} possibles sur ${nf(goal)}`}>
        {parts.map((p) => <b key={p.id} style={{ width: `${(p.total / scale) * 100}%`, background: p.color }} title={`${p.label} : ${nf(p.total)}`} />)}
        <i style={{ left: `${(goal / scale) * 100}%` }} />
      </div>

      <ul className="sources">
        {parts.map((p) => {
          const s = plan.sources.find((x) => x.id === p.id);
          return (
            <li key={p.id}>
              <span className="dot" style={{ background: p.color }} />
              <span className="t"><b>{p.label}</b>{" "}{s ? <span>{s.detail}</span> : <span>le nombre du jeu, à corriger dans la case</span>}</span>
              <span className="n">{p.id === "owned" ? "" : "+"}{nf(p.total)}</span>
            </li>
          );
        })}
      </ul>

      <p className="foot">
        Coût des livraisons d'ici la fin, aux prix d'aujourd'hui : {usd(costChosen * rate)} pour ta sélection
        {v.toAdd.length ? `, et ${usd(costAdd * rate)} de plus pour ${names(v.toAdd)}` : skipped ? `, et ${usd(costRest * rate)} de plus pour toutes les autres` : ""}.
        {plan.doubles.estimated ? ` Doubles livraisons : ${plan.doubles.known} au calendrier, ${plan.doubles.estimated} supposées ensuite (une par semaine).` : ""}
        {" "}{plan.sources.find((s) => s.id === "track")!.label} : {plan.sources.find((s) => s.id === "track")!.detail}.
      </p>
    </section>
  );
}
