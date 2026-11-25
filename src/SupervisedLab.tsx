import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { formatSize } from "./presentation";

type Folder = { id: number; absolute: string; path: string; reason: string; risk: string; checked: string; bytes: number | null; state: string; eligible: boolean; claims: { name: string; link: number | null }[] };
type Snapshot = { rows: Folder[]; message: string; available: number | null; history: string[]; total: number | null; warning: string; sent: number; delivery: string };
export function SupervisedLab({standalone = false}: {standalone?: boolean}) {
  const [lab, setLab] = useState<Snapshot | null>(null);
  const [selection, select] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previous, setPrevious] = useState<string[] | null>(null);
  const row = lab?.rows.find(r => r.id === selection && r.id === lab.available);
  async function act(action: string) {
    setBusy(true);
    setError("");
    try {
      if (action === "start") setPrevious(await invoke<string[]>("previous_attempts"));
      setLab(await invoke<Snapshot>("supervised_lab", { action, id: row?.id ?? null, checked: row?.checked ?? null }));
    } catch (e) { setError(String(e)); }
    finally { select(null); setBusy(false); }
  }
  async function inspect() {
    setBusy(true);
    setError("");
    try { setPrevious(await invoke<string[]>("previous_attempts")); }
    catch(e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  return <details open={standalone || undefined}><summary>Laboratorio de limpieza supervisada</summary>
    <p>Usa una base independiente y materiales ficticios. El envío se confirma en un diálogo de Windows.</p>
    <div className="actions"><button disabled={busy} onClick={() => void act(lab ? "scan" : "start")}>{lab ? "Analizar muestras" : "Preparar laboratorio ficticio"}</button>
    <button className="secondary" disabled={busy} onClick={() => void inspect()}>Consultar intentos de sesiones anteriores</button></div>
    {previous && <p role="status">{previous.length ? previous.join(" · ") : "Sin intentos registrados en los laboratorios de esta versión."}</p>}
    {busy && <p role="status">Procesando el laboratorio…</p>}{error && <p role="alert">{error}</p>}
    {lab && <>
      <p role="status">{lab.message || "Laboratorio preparado."} {lab.warning}</p>
      <p>Ocupación analizada · {lab.total === null ? "Sin medición" : formatSize(lab.total)} · Candidato · {formatSize(lab.rows.find(r=>r.id===lab.available)?.bytes ?? 0)} · Seleccionado · {formatSize(row?.bytes ?? 0)} · Enviado a Papelera (histórico) · {formatSize(lab.sent)} · Liberado físicamente · Sin medición</p>
      <ul>{lab.rows.map(r=><li key={r.id}>{r.id === lab.available && <input aria-label={"Seleccionar "+r.path} type="radio" checked={r.id===selection} disabled={busy} onChange={()=>select(r.id)}/>} <strong>{r.path}</strong> · {r.state} · {r.reason} {r.risk}</li>)}</ul>
      {row && <p>{row.claims[0]?.name} · {row.absolute} · {formatSize(row.bytes ?? 0)} · Análisis {new Date(row.checked).toLocaleString()}</p>}
      <button className="secondary" disabled={busy} onClick={() => invoke("open_recycle_bin").catch(e=>setError(String(e)))}>Abrir Papelera de Windows</button>
      <button disabled={busy || !row} onClick={()=>void act("send")}>Comprobar y confirmar envío a Papelera</button>
      <details><summary>Entrega histórica de la muestra</summary><p>{lab.delivery}</p></details>
      <details><summary>Historial del laboratorio</summary><ul>{lab.history.map((entry,i)=><li key={i}>{entry}</li>)}</ul></details>
    </>}
  </details>;
}
