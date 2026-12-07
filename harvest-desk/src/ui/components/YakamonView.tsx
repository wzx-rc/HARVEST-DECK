import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dayKey, dayLabel, groupByDay, isImageName, YAKA_TABS, type YakaData, type YakaFile, type YakaShot, type YakaTab } from "../../core/yakamon";
import { Icon } from "../icons";
import { YakaDashboard } from "./YakaDashboard";
import { YakaOverview } from "./YakaOverview";
import { bridge } from "../useAppState";
import { usePersisted } from "../usePersisted";

const time = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;

/** Outside Electron the pictures stay in memory, for the browser preview. */
let memory: YakaShot[] = [];
/** Example values for the browser preview. */
const DEMO: YakaData = {
  trading: [
    { day: "2026-12-04", time: "09:10:00", values: [
      { item: "Lumber", label: "Prix", value: 0.11, unit: "FLOWER" }, { item: "Iron Ore", label: "Prix", value: 0.35, unit: "FLOWER" },
      { item: "Clay Bricks", label: "Prix", value: 0.48, unit: "FLOWER" }, { label: "Solde", value: 3510, unit: "FLOWER" }] },
    { day: "2026-12-05", time: "05:35:59", values: [
      { item: "Lumber", label: "Prix", value: 0.12, unit: "FLOWER" }, { item: "Lumber", label: "Annonces", value: 75 },
      { item: "Iron Ore", label: "Prix", value: 0.335, unit: "FLOWER" }, { item: "Iron Ore", label: "Annonces", value: 85 },
      { item: "Clay Bricks", label: "Prix", value: 0.5, unit: "FLOWER" }, { item: "Clay Bricks", label: "Annonces", value: 46 }] },
    { day: "2026-12-05", time: "06:02:06", values: [{ label: "Solde", value: 3632.41, unit: "FLOWER" }] },
    { day: "2026-12-06", time: "11:09:03", values: [{ label: "Solde", value: 3632.41, unit: "FLOWER" }] },
    { day: "2026-12-07", time: "05:34:05", values: [{ label: "Solde", value: 3669.66, unit: "FLOWER" }] },
  ],
};

async function toFiles(list: File[]): Promise<YakaFile[]> {
  const imgs = list.filter((f) => f.type.startsWith("image/") || isImageName(f.name));
  // A pasted picture has no real file date: it is filed at the moment it is pasted.
  return Promise.all(imgs.map(async (f) => ({
    name: isImageName(f.name) ? f.name : `capture.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}`,
    at: f.lastModified || Date.now(),
    data: await f.arrayBuffer(),
  })));
}

/**
 * "Yakamon": screenshots of the game, dropped or pasted here and filed by day on this computer.
 * Nothing is read from the game itself (its terms forbid tools on its API).
 */
export function YakamonView() {
  const [view, setView] = usePersisted<YakaTab | "dash">("yakamon.tab", "trading");
  const dash = view === "dash";
  const tab: YakaTab = dash ? "trading" : view;
  const [all, setShots] = useState<YakaShot[]>([]);
  const [data, setData] = useState<YakaData | undefined>(undefined);
  const reload = useCallback(() => { const b = bridge(); if (b) void b.yakaData().then(setData); else setData(DEMO); }, []);
  const shots = useMemo(() => all.filter((s) => s.tab === tab), [all, tab]);
  const tabLabel = YAKA_TABS.find((t) => t.k === tab)!.label;
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const days = useMemo(() => groupByDay(shots), [shots]);
  const flat = useMemo(() => days.flatMap((d) => d.shots), [days]);
  const shown = flat.find((s) => s.id === open);

  useEffect(() => {
    const b = bridge();
    if (b) b.yakaList().then(setShots); else setShots(memory);
    reload();
  }, [reload]);

  const add = useCallback(async (list: File[]) => {
    const files = await toFiles(list);
    if (!files.length) return;
    setBusy(true);
    const b = bridge();
    if (b) setShots(await b.yakaAdd(tab, files));
    else {
      memory = [...memory, ...files.map((f, i) => {
        const day = dayKey(f.at);
        return { id: `${tab}/${day}/${f.at}-${i}-${f.name}`, tab, day, name: f.name, at: f.at, size: f.data.byteLength, url: URL.createObjectURL(new Blob([f.data])) };
      })];
      setShots(memory);
    }
    setBusy(false);
  }, [tab]);

  const remove = async (id: string) => {
    const i = flat.findIndex((s) => s.id === id);
    const next = flat[i + 1] ?? flat[i - 1];
    const b = bridge();
    if (b) setShots(await b.yakaRemove(id));
    else { memory = memory.filter((s) => s.id !== id); setShots(memory); }
    setOpen(next && next.id !== id ? next.id : null);
  };

  // Ctrl+V pastes a screenshot straight from the clipboard.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length && !dash) { e.preventDefault(); void add(files); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [add, dash]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const i = flat.findIndex((s) => s.id === open);
      if (e.key === "Escape") setOpen(null);
      else if (e.key === "ArrowRight" && flat[i + 1]) setOpen(flat[i + 1].id);
      else if (e.key === "ArrowLeft" && flat[i - 1]) setOpen(flat[i - 1].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, flat]);

  const openFolder = (day?: string) => { void bridge()?.yakaOpen(tab, day); };
  const today = dayKey(Date.now());

  return (
    <>
      <div className="seg yk-tabs" role="tablist" aria-label="Données Yakamon">
        {YAKA_TABS.map((t) => {
          const n = all.filter((s) => s.tab === t.k).length;
          return (
            <button key={t.k} role="tab" className="btn" aria-selected={view === t.k} aria-pressed={view === t.k}
              onClick={() => { setView(t.k); setOpen(null); }}>
              {t.label}{n ? <span className="yk-count">{n}</span> : null}
            </button>
          );
        })}
        <button role="tab" className="btn" aria-selected={dash} aria-pressed={dash} onClick={() => { setView("dash"); setOpen(null); }}>
          Tableau de bord
        </button>
      </div>

      {dash ? <YakaOverview data={data} onReload={reload} /> : (<>
      <YakaDashboard entries={data?.[tab] ?? []} />

      <div
        className={`yk-drop${over ? " over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}
      >
        <span className="yk-drop-icon" aria-hidden="true"><Icon name="image" size={26} /></span>
        <div className="yk-drop-text">
          <strong>{busy ? "Rangement…" : `Glisse tes captures ${tabLabel} ici`}</strong>
          <span className="dim small">ou colle-les avec Ctrl+V. Chacune est rangée au jour où elle a été prise.</span>
        </div>
        <button className="btn primary" onClick={() => input.current?.click()}>Choisir des images</button>
        <input ref={input} type="file" accept="image/*" multiple hidden
          onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </div>

      <div className="top2">
        <span className="dim small">
          {shots.length ? `${plural(shots.length, "capture")} sur ${plural(days.length, "jour")}. ` : ""}
          Gardées sur ce PC, un dossier par jour. Rien n'est lu depuis le jeu.
        </span>
        {bridge() ? <button className="btn yk-btn" onClick={() => openFolder()}>Ouvrir le dossier</button> : null}
      </div>

      {!days.length ? (
        <p className="dim yk-empty">Aucune capture {tabLabel} pour l'instant. Celles d'aujourd'hui iront dans le dossier {tab}/{today}.</p>
      ) : days.map((d) => (
        <section key={d.day} className="card yk-day">
          <header className="yk-day-head">
            <h3>{dayLabel(d.day)}</h3>
            <span className="dim small">{plural(d.shots.length, "capture")}</span>
            <span className="grow" />
            {bridge() ? <button className="btn yk-btn" onClick={() => openFolder(d.day)}>Dossier {d.day}</button> : null}
          </header>
          <div className="yk-grid">
            {d.shots.map((s) => (
              <button key={s.id} className="yk-thumb" onClick={() => setOpen(s.id)} title={s.name}>
                <img src={s.url} alt={`Capture de ${time(s.at)}`} loading="lazy" />
                <span className="yk-time">{time(s.at)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      </>)}

      {shown && !dash ? (
        <div className="yk-view" role="dialog" aria-modal="true" aria-label="Capture" onClick={() => setOpen(null)}>
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={shown.url} alt={`Capture du ${dayLabel(shown.day)} à ${time(shown.at)}`} />
            <figcaption>
              <span>{tabLabel} · {dayLabel(shown.day)} à {time(shown.at)}</span>
              <span className="grow" />
              <button className="btn" onClick={() => remove(shown.id)}>Supprimer</button>
              <button className="iconbtn" aria-label="Fermer" onClick={() => setOpen(null)}><Icon name="close" size={16} /></button>
            </figcaption>
          </figure>
        </div>
      ) : null}
    </>
  );
}
