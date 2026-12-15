import { useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import type { CleanupRow } from "./CleanupReview";
import { useToast } from "./ui/Toast";

type ScanSource = "storage" | "cleanup" | number;
type ScanOrigin = { client: number; source: ScanSource };
const stages = {
  preparing: "Preparando el análisis",
  measuring_root: "Midiendo el almacenamiento del cliente",
  discovering: "Identificando carpetas",
  measuring_folders: "Midiendo carpetas",
  updating: "Actualizando observaciones",
  evaluating: "Evaluando candidatos",
  finalizing: "Confirmando los resultados",
};
type Activity = { folder: string; files: number; logical: number; read: number };
type ScanProgress = { activity?: Activity | null; client: number; operation: string; stage: keyof typeof stages; count: [number, number] | null };
type ActiveScan = ScanOrigin & ScanProgress & { cancelling: boolean; cancelError?: string };
type RunningScan = ScanOrigin & {
  operation: string;
  started: boolean;
  finished: boolean;
  cancelRequested: boolean;
  cancellation?: Promise<void>;
};
type ScanResult = ScanOrigin & { status: "completed" | "warning" | "cancelled" | "error"; message: string };
type ScanOutcome = { omissions?: [string, string][]; rows: CleanupRow[]; checked_at: string; warning: string };
const cancelledMessage = "Análisis cancelado. Se conserva el inventario anterior.";

export function scanStage(scan: ActiveScan) {
  return scan.cancelling ? "Cancelando el análisis…" : stages[scan.stage];
}

export function scanCount(scan: ActiveScan) {
  return scan.count && scan.count[1] > 0 ? scan.count : null;
}

export function useStorageScan() {
  const notify = useToast();
  const current = useRef<RunningScan | null>(null);
  const [active, setActive] = useState<ActiveScan | null>(null);
  const [omissions, setOmissions] = useState<Record<number, [string, string][]>>({});
  const [result, setResult] = useState<ScanResult | null>(null);
  const [observations, setObservations] = useState<Record<number, number>>({});
  const [completedAt, setCompletedAt] = useState<Record<number, string>>({});

  function sendCancellation(run: RunningScan) {
    if (!run.started || !run.cancelRequested || run.finished || run.cancellation) return;
    run.cancellation = invoke<void>("storage_cancel", { client: run.client, operation: run.operation }).catch(error => {
      run.cancellation = undefined;
      run.cancelRequested = false;
      if (current.current === run && !run.finished) {
        setActive(previous => previous && { ...previous, cancelling: false, cancelError: String(error) });
      }
    });
  }

  async function start(client: number, source: ScanSource) {
    if (current.current) return null;
    const operation = crypto.randomUUID();
    const run: RunningScan = { client, source, operation, started: false, finished: false, cancelRequested: false };
    current.current = run;
    setActive({ client, source, operation, stage: "preparing", count: null, cancelling: false });
    setResult(null);
    let progress: Channel<ScanProgress> | undefined;
    try {
      progress = new Channel<ScanProgress>(event => {
        if (current.current !== run || run.finished || event.operation !== operation || event.client !== client) return;
        run.started = true;
        setActive(previous => previous?.operation === operation ? { ...previous, stage: event.stage, count: event.count, activity: event.activity } : previous);
        sendCancellation(run);
      });
      const { rows, checked_at, warning, omissions = [] } = await invoke<ScanOutcome>("storage_scan", { client, operation, progress });
      setOmissions(previous => ({ ...previous, [client]: omissions }));
      setCompletedAt(previous => ({ ...previous, [client]: checked_at }));
      setObservations(previous => ({ ...previous, [client]: (previous[client] ?? 0) + 1 }));
      setResult({ client, source, status: warning ? "warning" : "completed", message: warning || "Inventario actualizado." });
      if (warning) notify("warning", "Análisis completado con observaciones parciales. Consulta Archivos.");
      else notify("success", "Inventario actualizado.");
      return rows;
    } catch (error) {
      const message = String(error);
      const cancelled = message === cancelledMessage;
      setResult({
        client, source, status: cancelled ? "cancelled" : "error",
        message,
      });
      if (cancelled) notify("info", cancelledMessage);
      else notify("error", "No se pudo actualizar el inventario. Se conservan las mediciones anteriores.");
      return null;
    } finally {
      run.finished = true;
      if (progress) progress.onmessage = () => {};
      current.current = null;
      setActive(null);
    }
  }

  function cancel(client: number, source?: ScanSource) {
    const run = current.current;
    if (!run || run.client !== client || (source !== undefined && run.source !== source) ||
      run.finished || run.cancelRequested) return;
    run.cancelRequested = true;
    setActive(previous => previous && { ...previous, cancelling: true, cancelError: undefined });
    sendCancellation(run);
  }

  return { active, omissions, result, observations, completedAt, start, cancel };
}

export type StorageScan = ReturnType<typeof useStorageScan>;
