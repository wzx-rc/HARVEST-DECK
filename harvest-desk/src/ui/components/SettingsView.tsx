import { useEffect, useState } from "react";
import type { AppState } from "../../shared/types";
import { bridge, isPhone } from "../useAppState";

interface Props { state: AppState; onImport: () => void }

/** API key, farm id and history. The key is sent to the main process and never read back. */
export function SettingsView({ state, onImport }: Props) {
  const b = bridge(), phone = isPhone();
  const [farmId, setFarmId] = useState("");
  const [apiBase, setApiBase] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    b?.getSettings().then((s) => { setFarmId(s.farmId); setApiBase(s.apiBase); setHasKey(s.hasKey); });
  }, [b]);

  const [exported, setExported] = useState("");
  const [imported, setImported] = useState<{ ok: boolean; text: string } | null>(null);
  const exportHistory = async () => { const p = await b?.exportHistory?.(); if (p) setExported(p); };
  const importFile = async (f?: File) => {
    if (!f || !b?.importBackup) return;
    try {
      const s = await b.importBackup(await f.text());
      setImported({ ok: true, text: `Historique ajouté : ${s.ledger.length} mouvements et ${s.nft?.length ?? 0} échanges NFT.` });
    } catch (e) { setImported({ ok: false, text: (e as Error).message }); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!b) return;
    setSaving(true); setSaved(false);
    await b.saveSettings({ farmId: farmId.trim(), apiBase: apiBase.trim(), apiKey: apiKey.trim() || undefined });
    setSaving(false); setSaved(true); setApiKey("");
    if (apiKey.trim()) setHasKey(true);
  };

  const snaps = state.snapshots;
  const span = snaps.length > 1 ? (snaps[snaps.length - 1].at - snaps[0].at) / 86_400_000 : 0;

  return (
    <div className="settings">
      <section className="card" aria-labelledby="h-api">
        <h2 id="h-api">Connexion à la ferme</h2>
        <p className="hint">{phone ? "La clé reste dans le trousseau de cet appareil." : "La clé reste sur ce PC, dans le dossier de l'app."} Elle n'est jamais affichée ni envoyée ailleurs qu'à l'API du jeu.</p>
        {!b ? <p className="empty">Les réglages sont disponibles dans l'app PC. Ici, la page montre des données d'exemple.</p> : null}
        <form onSubmit={save}>
          <div className="field">
            <label htmlFor="key">Clé API Community</label>
            <input id="key" type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasKey ? "Clé enregistrée. Laisse vide pour la garder." : "Colle ta clé ici"} disabled={!b} />
            <small>Dans le jeu : Réglages, puis API Community. VIP actif et niveau 50 requis. Les chevrons &lt; &gt; sont retirés tout seuls.</small>
          </div>
          <div className="field">
            <label htmlFor="farm">Numéro de ferme</label>
            <input id="farm" inputMode="numeric" value={farmId} onChange={(e) => setFarmId(e.target.value)} placeholder="150782" disabled={!b} />
          </div>
          {phone ? null : <div className="field">
            <label htmlFor="base">Adresse de l'API</label>
            <input id="base" value={apiBase} onChange={(e) => setApiBase(e.target.value)} placeholder="https://api.sunflower-land.com" disabled={!b} />
          </div>}
          <div className="actions">
            <button className="btn primary" type="submit" disabled={!b || saving || !farmId.trim() || (!hasKey && !apiKey.trim())}>
              {saving ? "Connexion…" : "Enregistrer et actualiser"}
            </button>
            {saved && state.status === "ready" ? <span className="ok" role="status">Connecté à la ferme {state.farmId}.</span> : null}
            {saved && state.status === "error" ? <span className="bad" role="alert">{state.error}</span> : null}
            {saved && state.status === "needs-setup" ? <span className="bad" role="alert">Clé ou numéro de ferme manquant.</span> : null}
          </div>
        </form>
      </section>

      <section className="card" aria-labelledby="h-sync">
        <h2 id="h-sync">{phone ? "Historique du PC" : "iPhone et iPad"}</h2>
        {phone ? (<>
          <p className="hint">Reprend l'historique du PC : gains, ventes, achats NFT, cours du FL, prix et Yakamon. Sur le PC : Réglages, puis « Créer le fichier ». Enregistre-le dans Dropbox ou iCloud, et choisis-le ici.</p>
          <div className="actions">
            <label className="btn primary filebtn">Choisir le fichier
              <input type="file" accept=".json,application/json" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {imported ? <span className={imported.ok ? "ok" : "bad"} role="status">{imported.text}</span> : null}
          </div>
          <p className="foot">Tu peux recommencer quand tu veux : rien n'est compté deux fois.</p>
        </>) : (<>
          <p className="hint">Crée un fichier avec tout l'historique de ce PC, à ouvrir dans l'app iPhone ou iPad. La clé API n'est pas dedans.</p>
          <div className="actions">
            <button className="btn" onClick={exportHistory} disabled={!b?.exportHistory}>Créer le fichier</button>
            {exported ? <span className="ok" role="status">Enregistré : {exported}</span> : null}
          </div>
        </>)}
      </section>

      {phone ? null : <section className="card" aria-labelledby="h-log">
        <h2 id="h-log">Journal</h2>
        <p className="hint">Les erreurs et plantages sont notés dans un fichier sur ce PC (sans la clé API). En cas de souci, ouvre-le ou demande à Claude de le lire.</p>
        <div className="actions">
          <button className="btn" onClick={() => b?.openLogs()} disabled={!b}>Ouvrir le dossier du journal</button>
        </div>
      </section>}

      <section className="card" aria-labelledby="h-hist">
        <h2 id="h-hist">Historique</h2>
        <p className="hint">Les revenus sont une moyenne entre la plus ancienne et la plus récente photo des compteurs de la ferme. {phone ? "L'app en prend une à chaque lecture, GitHub complète quand elle est fermée, et tout est gardé 35 jours." : "L'app en prend une toutes les 10 minutes et les garde 35 jours."}</p>
        <dl className="facts">
          <dt>Photos gardées</dt><dd>{snaps.length}</dd>
          <dt>Période couverte</dt><dd>{span ? `${span.toFixed(1).replace(".", ",")} jours` : "pas encore assez"}</dd>
        </dl>
        {phone ? null : <><div className="actions">
          <button className="btn" onClick={onImport} disabled={!b || state.importing || state.status === "needs-setup"}>
            {state.importing ? "Lecture des sauvegardes…" : "Remplir avec les 7 derniers jours"}
          </button>
        </div>
        <p className="foot">Lit les sauvegardes publiques du jeu (environ 800 Mo chacune, lues en flux, rien n'est gardé sur le disque). Compte quelques minutes.</p></>}
      </section>
    </div>
  );
}
