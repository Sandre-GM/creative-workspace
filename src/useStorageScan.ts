import { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type ScanSource = "storage" | number;
type ScanOrigin = { client: number; source: ScanSource };
type ActiveScan = ScanOrigin & { cancelling: boolean; cancelError?: string };
type RunningScan = ScanOrigin & { finished: boolean; cancellation?: Promise<void> };
type ScanResult = ScanOrigin & { status: "completed" | "cancelled" | "error"; message: string };

export function useStorageScan() {
  const current = useRef<RunningScan | null>(null);
  const [active, setActive] = useState<ActiveScan | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [observations, setObservations] = useState<Record<number, number>>({});

  async function start(client: number, source: ScanSource) {
    if (current.current) return;
    const run: RunningScan = { client, source, finished: false };
    current.current = run;
    setActive({ client, source, cancelling: false });
    setResult(null);
    try {
      await invoke("storage_scan", { client });
      setObservations(previous => ({ ...previous, [client]: (previous[client] ?? 0) + 1 }));
      setResult({ client, source, status: "completed", message: "Inventario actualizado." });
    } catch (error) {
      const message = String(error);
      const cancelled = message.includes("Análisis cancelado");
      setResult({
        client, source, status: cancelled ? "cancelled" : "error",
        message: cancelled ? "Análisis cancelado. Se conserva el inventario anterior." : message,
      });
    } finally {
      run.finished = true;
      // Keep the slot until any cancel IPC settles, so it cannot reach the next run.
      if (run.cancellation) await run.cancellation;
      current.current = null;
      setActive(null);
    }
  }

  function cancel(client: number, source: ScanSource) {
    const run = current.current;
    if (!run || run.client !== client || run.source !== source || run.finished || run.cancellation) return;
    setActive({ client, source, cancelling: true });
    run.cancellation = invoke("storage_cancel", { client }).then(
      () => {},
      error => {
        run.cancellation = undefined;
        if (!run.finished) {
          setActive({ client, source, cancelling: false, cancelError: String(error) });
        }
      },
    );
  }

  return { active, result, observations, start, cancel };
}

export type StorageScan = ReturnType<typeof useStorageScan>;
