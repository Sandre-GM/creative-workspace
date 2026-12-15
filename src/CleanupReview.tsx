import { useEffect, useRef, useState, type RefObject } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { retentionLabels, type Job } from "./JobState";
import { formatSize } from "./presentation";
import { FolderOpen } from "lucide-react";
import { Button } from "./ui/Button";
import { InlineAlert, StatusIndicator } from "./ui/Feedback";
import { Modal } from "./ui/Modal";
import { ContextMenu } from "./ui/ContextMenu";
import type { StorageScan } from "./useStorageScan";
import { useToast } from "./ui/Toast";
import { StorageProgressBar, StorageScanProgress } from "./StorageScanProgress";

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
  cleaned_at?: string | null;
  can_authorize?: boolean;
  can_confirm_removal?: boolean;
  authorization_active?: boolean;
  claims: CleanupClaim[];
  eligible: boolean;
  reason: string;
  has_evidence: boolean;
};
export type CleanupAssessment = CleanupRow & { history: CleanupEvent[] };
type LocalAction = "open" | "check";
type Outcome = { id: number; status: string; detail: string; stale?: boolean; observed_at?: string; confirmed?: boolean };

const workStages = {
  validating: "Validando la carpeta y su evaluación",
  reading_evidence: "Comprobando contenido e identidad",
  recording: "Confirmando la evaluación",
  opening: "Solicitando la apertura en Explorer",
};
const cancelledWork = "Comprobación de limpieza cancelada.";
type WorkProgress = { stage: keyof typeof workStages; activity?: { read: number } | null };

function useCleanupWork(client: number) {
  const current = useRef<string | null>(null);
  const [progress, setProgress] = useState<WorkProgress | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const canCancel = progress?.stage === "validating" || progress?.stage === "reading_evidence";

  async function run<T>(command: string, args: Record<string, unknown>) {
    const operation = crypto.randomUUID();
    const channel = new Channel<WorkProgress>(update => {
      if (current.current === operation) setProgress(update);
    });
    current.current = operation;
    setProgress(null);
    setCancelling(false);
    setCancelError("");
    try {
      return await invoke<T>(command, { ...args, client, operation, progress: channel });
    } finally {
      channel.onmessage = () => {};
      current.current = null;
      setProgress(null);
    }
  }

  async function cancel() {
    const operation = current.current;
    if (!operation || !canCancel || cancelling) return;
    setCancelling(true);
    setCancelError("");
    try {
      await invoke("cleanup_cancel", { client, operation });
    } catch (error) {
      if (current.current === operation) {
        setCancelling(false);
        setCancelError(String(error));
      }
    }
  }

  return { run, cancel, progress, canCancel, cancelling, cancelError };
}

function CleanupWorkProgress({ work }: { work: ReturnType<typeof useCleanupWork> }) {
  const label = work.cancelling ? "Cancelando la comprobación" :
    work.progress ? workStages[work.progress.stage] : "Iniciando la comprobación";
  const read = work.progress?.activity?.read;
  return <div className="mt-2 grid gap-1">
    <StorageProgressBar label="Comprobación de limpieza" />
    <p role="status" className="text-cw-caption">{label}{read ? ` · ${formatSize(read)} leídos para evidencia` : ""}</p>
    {work.cancelError && <InlineAlert tone="warning" title={work.cancelError} urgent />}
  </div>;
}

export function cleanupLabel(row: CleanupRow) {
  if (row.cleaned_at) return "Archivos locales limpiados";
  if (row.eligible) return "Candidato para limpieza";
  if (row.can_authorize) return "Requiere autorización";
  return "Candidato bloqueado";
}

export function CleanupDecision({ client, row, disabled, onDone }: {
  client: number; row: CleanupRow; disabled?: boolean; onDone: () => void;
}) {
  const notify = useToast();
  const [selection, setSelection] = useState<{ checked: string; authorize: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const work = useCleanupWork(client);
  const authorizing = selection?.authorize ?? Boolean(row.can_authorize);
  if (!selection && !authorizing && !row.can_confirm_removal) return null;
  const action = authorizing ? "Autorizar limpieza" : "Confirmar limpieza anterior";
  async function confirm() {
    if (active.current || !selection) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      await work.run("cleanup_decision", {
        folder: row.id, checked: selection.checked,
        decision: authorizing ? "authorize" : "confirm_removal",
      });
      setSelection(null);
      notify("success", authorizing ? "Limpieza autorizada." : "Limpieza confirmada.");
      onDone();
    } catch (reason) {
      setError(String(reason));
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return <>
    <Button variant="outline" size="compact" disabled={disabled} aria-haspopup="dialog" onClick={() => {
      setError("");
      setSelection({ checked: row.checked, authorize: authorizing });
    }}>{action}</Button>
    <Modal open={!!selection} size="compact" canClose={!busy}
      title={authorizing ? "¿Autorizar limpieza de esta carpeta?" : "¿Confirmar la limpieza anterior?"}
      onRequestClose={() => setSelection(null)} footer={<>
        <Button variant="ghost" disabled={busy && (!work.canCancel || work.cancelling)}
          onClick={() => busy ? void work.cancel() : setSelection(null)}>{busy && authorizing ? "Cancelar comprobación" : "Cancelar"}</Button>
        <Button variant="primary" loading={busy} disabled={busy || disabled} onClick={() => void confirm()}>{action}</Button>
      </>}>
      <p className="path mb-2">{row.path}</p>
      {authorizing ? <>
        <p>Se detectaron cambios locales posteriores o simultáneos a la verificación de la entrega. Estos cambios podrían no estar respaldados.</p>
        <p>Puedes autorizar la limpieza si ya no necesitas conservar los archivos locales.</p>
      </> : <p>Confirma que retiraste intencionadamente la carpeta. Creative Workspace comprobará su ausencia local y conservará la ruta histórica.</p>}
      {busy && authorizing && <CleanupWorkProgress work={work} />}
      {error && <InlineAlert tone={error === cancelledWork ? "warning" : "danger"} title={error} urgent />}
    </Modal>
  </>;
}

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
        {row.cleaned_at ? "Medición histórica" : row.state} · {logicalSize(row.bytes)}{row.files !== null && ` · ${row.files} archivos`}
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
      <p><strong>{cleanupLabel(row)}</strong> · {row.reason} {row.risk}</p>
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

type Operation = { client: number; action: "cancel"; request: string; selection: ReturnType<typeof cleanupSelection>[] };
export type CleanupSession = {
  job?: number;
  rows: readonly CleanupRow[];
  returnFocus?: RefObject<HTMLElement | null>;
  onClose: (stale: readonly number[], abandoned: boolean, needsAnalysis: boolean, finished?: readonly number[]) => void;
};
export type StartCleanup = (session: CleanupSession) => void;

export function folderStatus(state: string): "success" | "warning" | "neutral" {
  return ["Disponible", "Limpiada"].includes(state) ? "success" : ["Ruta no encontrada", "Inaccesible", "Parcial", "Requiere revisión"].includes(state)
    ? "warning" : "neutral";
}

function completeMeasurement(row: CleanupRow): row is CleanupRow & { bytes: number; files: number } {
  return row.state === "Disponible" && row.skipped === 0 && !row.risk &&
    row.measured !== null && row.measured === row.checked && row.bytes !== null && row.files !== null;
}

function compareMeasurement(before: CleanupRow, outcome?: Outcome, after?: CleanupRow) {
  if (!after || before.path !== after.path || !(Date.parse(after.checked) > Date.parse(before.checked))) return null;
  // A fresh absent route has no footprint at that location. Its retained bytes
  // describe the earlier measurement, not the result of this scan.
  if (outcome?.status === "Carpeta ausente" && ["Ruta no encontrada", "Limpiada"].includes(after.state) && completeMeasurement(before)) {
    return { empty: false, reduction: before.bytes };
  }
  if (outcome?.status !== "Carpeta modificada" || !completeMeasurement(after)) return null;
  return {
    empty: after.bytes === 0 && after.files === 0,
    reduction: completeMeasurement(before) ? before.bytes - after.bytes : null,
  };
}

function outcomeLabel(outcome?: Outcome, measurement?: ReturnType<typeof compareMeasurement>) {
  if (outcome?.confirmed) return "Archivos locales limpiados";
  if (outcome?.status === "Carpeta ausente") return "Retirada de su ubicación registrada";
  if (measurement?.empty) return "Carpeta sin archivos";
  if (measurement?.reduction != null && measurement.reduction > 0) return "Contenido reducido";
  if (outcome?.status === "Carpeta disponible") return "Carpeta disponible · Sin cambios observados";
  if (outcome?.status === "Carpeta modificada") return "Contenido modificado";
  if (!outcome) return "Comprobación pendiente";
  return "Disponibilidad sin confirmar";
}

export function CleanupReview({ client, clientName, job, rows, returnFocus, open, invalidated, onSuspend, onRefresh, onClose, storageScan }: Omit<CleanupSession, "onClose"> & {
  client: number;
  clientName: string;
  open: boolean;
  invalidated: boolean;
  onSuspend: () => void;
  onRefresh: () => void;
  onClose: CleanupSession["onClose"];
  storageScan: StorageScan;
}) {
  const mounted = useRef(true);
  const inFlight = useRef(false);
  const work = useCleanupWork(client);
  const [position, setPosition] = useState(0);
  const [opened, setOpened] = useState(false);
  const [removal, setRemoval] = useState<Outcome | null>(null);
  const [removalError, setRemovalError] = useState("");
  const [omitted, setOmitted] = useState<number[]>([]);
  const [observations, setObservations] = useState<Record<number, Outcome>>({});
  const [busy, setBusy] = useState<"open" | "finish" | "cancel" | "scan" | null>(null);
  const [failed, setFailed] = useState<{ operation: Operation; message: string } | null>(null);
  const [openError, setOpenError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [updated, setUpdated] = useState<CleanupRow[] | null>(null);
  const row = rows[position];
  const complete = !row;
  const currentObservation = row && observations[row.id];
  const canOpen = row?.eligible && row.has_evidence && !currentObservation?.stale;
  const stale = invalidated ? rows.map(item => item.id) :
    Object.values(observations).filter(item => item.stale).map(item => item.id);
  const display = rows.map(item => ({
    item,
    outcome: observations[item.id],
    measurement: compareMeasurement(item, observations[item.id], updated?.find(entry => entry.id === item.id)),
  }));
  const comparable = display.filter(({ measurement }) => measurement?.reduction != null);
  const comparablePaths = comparable.map(({ item }) => item.path.replaceAll("/", "\\").toLowerCase());
  const reduction = comparable.reduce((total, { measurement }, index) => total +
    (comparablePaths.some((path, other) => comparablePaths[index].startsWith(path + "\\") ||
      other < index && comparablePaths[index] === path) ? 0 : (measurement?.reduction ?? 0)), 0);
  const favorable = display.some(({ outcome, measurement }) =>
    outcome?.status === "Carpeta ausente" || (measurement?.reduction ?? 0) > 0);
  const checked = Object.values(observations);
  const hasUncertain = checked.some(outcome => !["Carpeta ausente", "Carpeta disponible", "Carpeta modificada"].includes(outcome.status));
  const hasChanges = checked.some(outcome => ["Carpeta ausente", "Carpeta modificada"].includes(outcome.status));
  const pending = !complete || busy !== null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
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
    const finished = complete && !abandoned ? display.filter(({ outcome, measurement }) =>
      outcome?.status === "Carpeta ausente" || outcome?.status === "Carpeta disponible" || measurement?.reduction != null,
    ).map(({ item }) => item.id) : [];
    onClose(stale.filter(id => !finished.includes(id)), abandoned, !updated && checked.some(item => item.stale), finished);
  }

  async function prepareAndOpen(folder: CleanupRow) {
    if (inFlight.current || invalidated || !canOpen) return;
    inFlight.current = true;
    setBusy("open");
    setOpenError("");
    try {
      const outcome = await work.run<Outcome>("cleanup_local_folder", {
        action: "open" satisfies LocalAction, selection: cleanupSelection(folder, job),
      });
      if (!mounted.current) return;
      if (outcome.status === "Apertura solicitada") setOpened(true);
      else {
        // An absence discovered during opening did not follow a successful
        // opening for this review, so it cannot count as a completed removal.
        setObservations(previous => ({ ...previous, [folder.id]: { ...outcome, status: "Disponibilidad sin confirmar" } }));
      }
    } catch (error) {
      if (mounted.current) setOpenError(String(error));
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  async function next(outcome?: Outcome, skip = false) {
    const nextPosition = position + 1;
    const observed = outcome ? { ...observations, [outcome.id]: outcome } : observations;
    if (outcome) setObservations(observed);
    if (skip && row) setOmitted(previous => [...previous, row.id]);
    setOpened(false);
    setOpenError("");
    setPosition(nextPosition);
    if (nextPosition === rows.length && Object.values(observed).some(item =>
      item.status === "Carpeta ausente" || item.status === "Carpeta modificada")) {
      setBusy("scan");
      const snapshot = await storageScan.start(client, "cleanup");
      const summary = snapshot && await invoke<{ total: number | null; warning: string }>("storage_summary", { client }).catch(() => null);
      if (mounted.current) {
        if (summary && summary.total !== null && !summary.warning) setUpdated(snapshot);
        onRefresh();
      }
    }
  }

  async function finishFolder() {
    if (inFlight.current || invalidated || !row || !opened) return;
    inFlight.current = true;
    setBusy("finish");
    setOpenError("");
    try {
      let outcome: Outcome;
      try {
        outcome = await work.run<Outcome>("cleanup_local_folder", {
          action: "check" satisfies LocalAction, selection: cleanupSelection(row, job),
        });
      } catch (error) {
        if (String(error) === cancelledWork) {
          if (mounted.current) setOpenError(cancelledWork);
          return;
        }
        outcome = { id: row.id, status: "Disponibilidad sin confirmar", detail: String(error) };
      }
      if (mounted.current) {
        if (outcome.observed_at) {
          setRemovalError("");
          setRemoval(outcome);
        } else {
          await next(outcome);
        }
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  async function finishRemoval(confirm: boolean) {
    if (!removal?.observed_at || inFlight.current) return;
    inFlight.current = true;
    setBusy("finish");
    setRemovalError("");
    try {
      if (confirm) await work.run("cleanup_decision", {
        folder: removal.id, checked: removal.observed_at, decision: "confirm_removal",
      });
      if (mounted.current) {
        setRemoval(null);
        await next({ ...removal, confirmed: confirm });
      }
    } catch (reason) {
      if (mounted.current) setRemovalError(String(reason));
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  async function skipFolder() {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      await next(undefined, true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  async function cancel() {
    if (inFlight.current) return;
    if (invalidated || complete) {
      close();
      return;
    }
    if (rows.length > 1 || opened || currentObservation) {
      setLeaving(true);
      return;
    }
    const request: Operation = failed?.operation ?? {
      client, action: "cancel", request: crypto.randomUUID(), selection: rows.map(item => cleanupSelection(item, job)),
    };
    inFlight.current = true;
    setBusy("cancel");
    try {
      const outcomes = await invoke<Outcome[]>("cleanup_review", request);
      if (!mounted.current) return;
      onClose(outcomes.filter(item => item.stale).map(item => item.id), false, false);
    } catch (error) {
      if (mounted.current) setFailed({ operation: request, message: String(error) });
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  const reviewOptions = [
    { id: "pause", label: "Pausar revisión", onSelect: onSuspend },
    { id: "skip", label: "Omitir", onSelect: () => void skipFolder() },
  ];
  const doneTitle = favorable && !hasUncertain ? "Limpieza completada" : hasUncertain ? "Resultado de la limpieza" : "Revisión finalizada";
  return (
    <Modal open={open} returnFocus={returnFocus} title={busy === "scan" ? "Finalizando limpieza" : complete ? doneTitle : "Preparar limpieza"}
      className="cw-ui cleanupDialog" canClose={!busy || busy === "scan"}
      onRequestClose={() => busy === "scan" ? onSuspend() : void cancel()} footer={leaving ? <>
        <Button variant="outline" onClick={() => setLeaving(false)}>Seguir en la revisión</Button>
        <Button variant="danger" onClick={() => close(true)}>Abandonar revisión</Button>
      </> : removal ? <>
        <Button variant="ghost" disabled={!!busy} onClick={() => void finishRemoval(false)}>Continuar sin confirmar</Button>
        <Button variant="primary" loading={busy === "finish"} disabled={!!busy}
          onClick={() => void finishRemoval(true)}>Confirmar retirada manual</Button>
      </> : complete ? <>
        {busy === "scan" && <Button variant="ghost" disabled={storageScan.active?.cancelling}
          onClick={() => storageScan.cancel(client, "cleanup")}>Cancelar actualización</Button>}
        {busy === "scan" && <Button variant="outline" onClick={onSuspend}>Consultar espacio</Button>}
        <Button variant="primary" disabled={!!busy} onClick={() => close()}>Finalizar</Button>
      </> : <>
        <Button variant="ghost" disabled={!!busy && (!work.canCancel || work.cancelling)}
          onClick={() => busy ? void work.cancel() : void cancel()}>
          {busy === "open" || busy === "finish" ? "Cancelar comprobación"
            : invalidated ? "Cerrar revisión" : failed ? "Reintentar cancelación" : "Cancelar"}
        </Button>
        {!invalidated && !busy && <ContextMenu label="Opciones de revisión" actions={reviewOptions} />}
        {!invalidated && !opened && (canOpen || busy === "open") && !failed && (
          <Button variant="primary" icon={FolderOpen} loading={busy === "open"} disabled={!!busy}
            onClick={() => void prepareAndOpen(row)}>Abrir en Explorador</Button>
        )}
        {!invalidated && opened && <Button variant="primary" loading={busy === "finish"} disabled={!!busy}
          onClick={() => void finishFolder()}>Finalizar limpieza</Button>}
      </>}>
      <div className="grid gap-3">
        {leaving && <InlineAlert tone="warning" title="¿Abandonar la revisión?">
          Perderás la selección temporal. Los registros de los encargos se conservarán.
        </InlineAlert>}
        {!complete && invalidated && <InlineAlert tone="warning" title="Selección desactualizada">
          Actualiza la evaluación antes de abrir la carpeta.
        </InlineAlert>}
        {complete ? busy === "scan" ? (
          storageScan.active?.client === client && storageScan.active.source === "cleanup"
            ? <StorageScanProgress scan={storageScan} clientName={clientName} showCancel={false} />
            : <p role="status">Actualizando el resultado de las carpetas revisadas…</p>
        ) : <>
          {favorable && <p><StatusIndicator tone="success">Cambios confirmados en el espacio de trabajo</StatusIndicator></p>}
          {reduction > 0 && <p className="text-cw-heading text-cw-status-success">
            {formatSize(reduction)} menos de almacenamiento lógico analizado en las ubicaciones revisadas.
          </p>}
          <ul className="grid gap-2">
            {display.map(({ item, outcome, measurement }) => (
              <li key={item.id} className="grid gap-1 rounded-cw-md border border-cw-border-subtle bg-cw-surface-secondary p-3">
                <strong>{item.path.split(/[\\/]/).at(-1)}</strong>
                <StatusIndicator tone={outcome?.status === "Carpeta ausente" || measurement?.empty || (measurement?.reduction ?? 0) > 0 ? "success"
                  : !outcome || outcome.status === "Carpeta disponible" ? "neutral" : "warning"}>
                  {omitted.includes(item.id) ? "Omitida" : outcomeLabel(outcome, measurement)}
                </StatusIndicator>
                {item.bytes !== null && (measurement?.reduction == null || reduction <= 0) &&
                  <p className="text-cw-caption text-cw-text-secondary">Tamaño anterior registrado · {formatSize(item.bytes)}</p>}
              </li>
            ))}
          </ul>
          <p>El encargo, sus entregas, relaciones y enlaces históricos permanecen registrados.</p>
          <details>
            <summary className="cursor-pointer text-cw-label text-cw-brand-text">Detalles del resultado y la medición</summary>
            {hasChanges && !updated && <p>No se obtuvo un análisis actualizado para comparar tamaños.</p>}
            {updated && <p>La comparación se limita a las ubicaciones revisadas y excluye tamaños superpuestos.</p>}
            {display.map(({ item, outcome }) => (
              <div key={item.id} className="mt-2">
                <p>{item.path} · {outcome?.status ?? "Comprobación pendiente"}</p>
                {outcome && <p>{outcome.detail}</p>}
                {outcome?.status === "Carpeta ausente" && <p>El destino de los materiales no está confirmado.</p>}
              </div>
            ))}
          </details>
        </> : row && <>
          <p role="status" className="text-cw-text-secondary">Carpeta {position + 1} de {rows.length}</p>
          <article className="grid gap-2 rounded-cw-lg border border-cw-border-subtle bg-cw-surface-secondary p-4">
            <h3 className="text-cw-heading">{row.path.split(/[\\/]/).at(-1)}</h3>
            <p className="text-cw-caption text-cw-text-secondary">{row.path}</p>
            {!row.eligible && <p><StatusIndicator tone="warning">Candidato bloqueado</StatusIndicator> · {row.reason}</p>}
            {row.eligible && !row.has_evidence && <p>Actualiza el análisis antes de abrir esta carpeta.</p>}
            {currentObservation && <p><StatusIndicator tone="warning">Disponibilidad sin confirmar</StatusIndicator></p>}
          </article>
          <p>{removal ? "Se comprobó la ausencia de la carpeta. Confirma si la retiraste intencionadamente."
            : opened ? "Cuando termines en Explorer, vuelve y pulsa Finalizar limpieza."
            : "En Windows puedes retirar los archivos o la carpeta completa de este encargo. Conserva las carpetas de otros encargos, jornadas y recursos protegidos."}</p>
          {(busy === "open" || busy === "finish" && !removal) && <CleanupWorkProgress work={work} />}
          {busy === "finish" && removal && <p role="status">Comprobando la ausencia y registrando el resultado…</p>}
          {removalError && <InlineAlert tone="danger" title={removalError} urgent />}
          {openError && <InlineAlert tone="warning" title={openError} urgent />}
          {failed && <InlineAlert tone="warning" title="No se pudo completar la solicitud. Puedes volver a intentarlo." urgent />}
          <details>
            <summary className="cursor-pointer text-cw-label text-cw-brand-text">Detalles de la carpeta</summary>
            <CleanupFolder row={row} job={job} />
            {currentObservation && <p>{currentObservation.detail}</p>}
            {failed && <p>{failed.message}</p>}
          </details>
        </>}
      </div>
    </Modal>
  );
}
