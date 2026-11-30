import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { retentionLabels, type Job } from "./JobState";
import { formatSize } from "./presentation";

export type CleanupClaim = {
  job: number;
  name: string;
  revision: number | null;
  current_revision: number | null;
  retention: Job["retention"];
  lifecycle: Job["lifecycle"];
  link: number | null;
};
export type CleanupEvent = { path: string; started: string; result: string; detail: string };
export type CleanupRow = {
  id: number;
  path: string;
  absolute: string;
  origin: string | null;
  kind: string;
  checked: string;
  measured: string | null;
  state: string;
  risk: string;
  bytes: number | null;
  files: number | null;
  skipped: number;
  protected: boolean;
  retired: string | null;
  claims: CleanupClaim[];
  eligible: boolean;
  reason: string;
  has_evidence: boolean;
};
export type CleanupAssessment = CleanupRow & { history: CleanupEvent[] };
type Action = "simulate" | "review" | "cancel";
type LocalAction = "open" | "check";
type Outcome = { id: number; status: string; detail: string; stale?: boolean };

const cleanupTime = (date: string | null) =>
  date ? new Date(date).toLocaleString("es-MX") : "Sin medición";
export const logicalSize = (bytes: number | null) =>
  bytes === null ? "Sin medición" : formatSize(bytes);

export function candidateSize(rows: readonly CleanupRow[]) {
  const candidates = rows.filter(row => row.eligible)
    .map(row => ({ path: row.path.replaceAll("/", "\\").toLowerCase(), bytes: row.bytes }))
    .sort((a, b) => a.path.length - b.path.length);
  if (!candidates.length) return "Sin candidatos elegibles";
  const paths: string[] = [];
  let total: number | null = null;
  let unmeasured = 0;
  for (const row of candidates) {
    if (paths.some(path => row.path === path || row.path.startsWith(path + "\\"))) continue;
    paths.push(row.path);
    if (row.bytes === null) unmeasured++;
    else total = (total ?? 0) + row.bytes;
  }
  return total !== null && unmeasured
    ? `${logicalSize(total)} medidos · ${unmeasured} sin medición`
    : logicalSize(total);
}

function cleanupSelection(row: CleanupRow, job: number | null = null) {
  return {
    id: row.id,
    checked: row.checked,
    expected: {
      job,
      protected: row.protected,
      eligible: row.eligible,
      claims: row.claims.map(({ job, revision, current_revision, retention, lifecycle }) =>
        ({ job, revision, current_revision, retention, lifecycle })),
    },
  };
}

export function sameCleanupSelection(before: CleanupRow, now?: CleanupRow) {
  return now !== undefined &&
    JSON.stringify(cleanupSelection(before)) === JSON.stringify(cleanupSelection(now));
}

export function CleanupFolder({ row, job }: { row: CleanupRow; job?: number }) {
  const claims = job === undefined ? row.claims : row.claims.filter(claim => claim.job === job);
  return (
    <div className="cleanupFolder">
      <p className="path">{row.absolute || row.path}</p>
      <p>
        {row.state} · {logicalSize(row.bytes)}{row.files !== null && ` · ${row.files} archivos`}
        {row.skipped > 0 && ` · ${row.skipped} omitidos`}
      </p>
      <p>{row.measured === row.checked ? "Último análisis" : "Última comprobación"} · {cleanupTime(row.checked)}
        {row.measured !== row.checked && ` · Medición · ${cleanupTime(row.measured)}`}
      </p>
      {claims.length > 0 && (
        <ul>
          {claims.map(claim => (
            <li key={`${claim.job}/${claim.revision}`}>
              {claim.name} · {claim.revision === null ? "Original" : `Revisión #${claim.revision}`}
              {claim.revision === claim.current_revision ? " · Ciclo vigente" : " · Ciclo anterior"}
              {" · "}{retentionLabels[claim.retention]}
              {claim.lifecycle === "archived" && " · Archivado"}
              {claim.lifecycle === "removed" && " · Papelera administrativa"}
            </li>
          ))}
        </ul>
      )}
      <p><strong>{row.eligible ? "Candidato para limpieza" : "Candidato bloqueado"}</strong> · {row.reason} {row.risk}</p>
      {row.protected && <p>Protección de inventario activa.</p>}
      {row.eligible && !row.has_evidence && <p>Actualiza el análisis para comprobar.</p>}
    </div>
  );
}

export function CleanupHistory({ events }: { events: readonly CleanupEvent[] }) {
  return (
    <details>
      <summary>Resultados anteriores</summary>
      {events.length
        ? events.map((event, index) => (
          <p key={index}>{cleanupTime(event.started)} · {event.path} · {event.result} · {event.detail}</p>
        ))
        : <p>Sin resultados registrados.</p>}
    </details>
  );
}

type Operation = { client: number; action: Action; request: string; selection: ReturnType<typeof cleanupSelection>[] };
type Result = Outcome & { action: Action };

export function CleanupReview({ client, job, rows, sequential, onClose }: {
  client: number;
  job?: number;
  rows: readonly CleanupRow[];
  sequential: boolean;
  onClose: (stale: readonly number[], abandoned: boolean, needsAnalysis: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef(false);
  const inFlight = useRef(false);
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const [omitted, setOmitted] = useState<number[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [localResults, setLocalResults] = useState<Outcome[]>([]);
  const [localError, setLocalError] = useState("");
  const [busy, setBusy] = useState<Action | LocalAction | null>(null);
  const [failed, setFailed] = useState<{ operation: Operation; message: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const finished = sequential && position === rows.length;
  const shown = sequential && !finished ? [rows[position]] : rows;
  const stale = [...results, ...localResults].filter(result => result.stale).map(result => result.id);
  const individual = !finished && shown.length === 1 ? shown[0] : null;
  const reviewed = results.some(result => result.action === "review" || result.stale) || localResults.length > 0;
  const recorded = (row: CleanupRow, action: Action) =>
    results.some(result => result.id === row.id && result.action === action && !result.stale);
  const blocked = shown.some(row => stale.includes(row.id));

  useLayoutEffect(() => {
    const element = dialog.current;
    active.current = true;
    element?.showModal();
    return () => {
      active.current = false;
      element?.close();
    };
  }, []);

  const pending = (sequential && !finished) || busy !== null || failed !== null;
  useEffect(() => {
    if (!pending) return;
    function confirmExit(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", confirmExit);
    return () => window.removeEventListener("beforeunload", confirmExit);
  }, [pending]);

  function close(abandoned = false) {
    dialog.current?.close();
    onClose(stale, abandoned, localResults.some(result => result.stale) ||
      results.some(result => result.status === "Modificada desde el análisis"));
  }

  async function execute(operation: Operation) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(operation.action);
    setFailed(null);
    try {
      const outcomes = await invoke<Outcome[]>("cleanup_review", operation);
      if (!active.current) return;
      const nextStale = outcomes.filter(outcome => outcome.stale).map(outcome => outcome.id);
      if (operation.action === "cancel" && nextStale.length === 0) {
        close();
      } else {
        setResults(previous => [...previous, ...outcomes.map(outcome => ({ ...outcome, action: operation.action }))]);
      }
    } catch (error) {
      if (active.current) setFailed({ operation, message: String(error) });
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(null);
    }
  }

  function send(action: Action, targets: readonly CleanupRow[] = shown) {
    void execute({
      client,
      action,
      request: crypto.randomUUID(),
      selection: targets.map(row => cleanupSelection(row, job)),
    });
  }

  async function inspectLocal(action: LocalAction, row: CleanupRow) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(action);
    setLocalError("");
    try {
      const outcome = await invoke<Outcome>("cleanup_local_folder", {
        client, action, selection: cleanupSelection(row, job),
      });
      if (active.current) {
        setLocalResults(previous => [...previous.filter(result => result.id !== row.id), outcome]);
      }
    } catch (error) {
      if (active.current) setLocalError(String(error));
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(null);
    }
  }

  function leave() {
    if (inFlight.current) return;
    if (finished || (!sequential && !failed && reviewed)) {
      close();
    } else if (sequential || failed) {
      setLeaving(true);
    } else {
      send("cancel", rows);
    }
  }

  return (
    <dialog ref={dialog} className="cleanupDialog" aria-labelledby="cleanup-heading"
      onCancel={event => { event.preventDefault(); leave(); }}>
      <h2 id="cleanup-heading">{sequential ? "Revisión secuencial" : "Revisar carpetas seleccionadas"}</h2>
      <p>{rows.length} {rows.length === 1 ? "carpeta" : "carpetas"} · Tamaño lógico candidato · {candidateSize(rows)}</p>
      {sequential && (
        <p role="status">{finished ? "Fin del recorrido" : `Carpeta ${position + 1} de ${rows.length}`}
          {paused && " · Revisión en pausa"}{omitted.length > 0 && ` · ${omitted.length} omitidas`}
        </p>
      )}
      {!paused && shown.map(row => (
        <article key={row.id}>
          <CleanupFolder row={row} job={job} />
          {omitted.includes(row.id) && <p>Omitida en el recorrido.</p>}
          {results.filter(result => result.id === row.id).map((result, index) => (
            <p key={index} role="status">
              <strong>{result.action === "simulate" && !result.stale ? "Simulación realizada" : result.status}</strong>
              {" · "}{result.detail}
              {result.action === "review" && result.status === "Comprobación correcta" && " Comprobación realizada."}
            </p>
          ))}
          {localResults.filter(result => result.id === row.id).map(result => (
            <p key={result.id} role="status"><strong>{result.status}</strong> · {result.detail}</p>
          ))}
        </article>
      ))}
      {busy && <p role="status">{busy === "review" || busy === "check" ? "Comprobación en curso…" :
        busy === "open" ? "Validando carpeta para abrir…" : "Registrando la solicitud…"}</p>}
      {localError && <p role="alert">{localError}</p>}
      {failed && (
        <p role="alert">La solicitud no se pudo confirmar por completo. Puede haber resultados registrados. {failed.message}</p>
      )}
      {leaving && (
        <div role="group" aria-label="Confirmar abandono de la revisión">
          <p>Si sales ahora, perderás la selección temporal. Los resultados registrados seguirán disponibles.</p>
          <button onClick={() => close(true)}>Abandonar revisión</button>{" "}
          <button className="secondary" onClick={() => setLeaving(false)}>Seguir en la revisión</button>
        </div>
      )}
      <p>La simulación registra la vista previa. La comprobación contrasta la carpeta con la huella del análisis.</p>
      <p>Retirada no habilitada en Creative Workspace. Cualquier retirada se realiza manualmente en Windows.</p>
      {!leaving && (
        <div className="actions">
          <button className="secondary" disabled={!!busy} onClick={leave}>
            {finished || (!sequential && reviewed) ? "Cerrar" : sequential ? "Salir de la revisión" : "Cancelar"}
          </button>
          {failed && <button disabled={!!busy} onClick={() => void execute(failed.operation)}>Reintentar solicitud</button>}
          {!finished && !paused && (
            <>
              <button disabled={!!busy || !!failed || blocked || shown.every(row => recorded(row, "simulate"))}
                onClick={() => send("simulate")}>{sequential ? "Simular carpeta" : "Simular selección"}</button>
              <button disabled={!!busy || !!failed || blocked || shown.every(row => recorded(row, "review")) ||
                !shown.some(row => row.eligible && row.has_evidence)}
                onClick={() => send("review")}>{sequential ? "Comprobar carpeta seleccionada" : "Comprobar selección"}</button>
              {individual?.eligible && !blocked && <>
                <button disabled={!!busy || !!failed}
                  onClick={() => void inspectLocal("open", individual)}>Abrir carpeta para revisar</button>
                <button className="secondary" disabled={!!busy || !!failed}
                  onClick={() => void inspectLocal("check", individual)}>Comprobar disponibilidad local</button>
              </>}
            </>
          )}
          {sequential && !finished && (
            <>
              <button className="secondary" disabled={!!busy || !!failed} onClick={() => setPaused(!paused)}>
                {paused ? "Reanudar" : "Pausar"}
              </button>
              {!paused && (
                <>
                  <button disabled={!!busy || !!failed} onClick={() => { setLocalError(""); setPosition(position + 1); }}>Continuar</button>
                  <button className="secondary" disabled={!!busy || !!failed}
                    onClick={() => { setLocalError(""); setOmitted([...omitted, rows[position].id]); setPosition(position + 1); }}>Omitir</button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
