import { scanCount, scanStage, type StorageScan } from "./useStorageScan";
import { formatSize } from "./presentation";
import { Button } from "./ui/Button";

export function StorageProgressBar({ label, count }: { label: string; count?: [number, number] | null }) {
  return <div className="overflow-hidden bg-[#EAEAEA] h-[4px]" role="progressbar" aria-label={label}
    aria-valuemin={count ? 0 : undefined} aria-valuemax={count?.[1]} aria-valuenow={count?.[0]}
    aria-valuetext={count ? `${count[0]} de ${count[1]} carpetas` : undefined}>
    <div className={`h-full bg-[#946A20] ${count ? "motion-safe:transition-[width] motion-safe:duration-150" : "cw-scan-indeterminate"}`}
      style={count ? { width: `${count[0] / count[1] * 100}%` } : undefined} />
  </div>;
}

export function StorageScanProgress({ scan, clientName, showCancel = true, restricted = false }: {
  scan: StorageScan;
  clientName: string;
  showCancel?: boolean;
  restricted?: boolean;
}) {
  const active = scan.active;
  if (!active) return null;
  const count = scanCount(active);
  return <section className="cw-ui min-w-0 bg-cw-surface-primary" aria-label="Análisis de almacenamiento">
    <StorageProgressBar label={`Progreso del análisis de ${clientName}`} count={count} />
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
      <p role="status" className="min-w-0 flex-1 text-cw-caption [overflow-wrap:anywhere]">
        <strong>{clientName}</strong> · {scanStage(active)}
        {active.activity && <> · {active.activity.folder || "Raíz del cliente"} · {active.activity.files} archivos · {formatSize(active.activity.logical)} lógicos
          {active.activity.read > 0 && <> · {formatSize(active.activity.read)} leídos para evidencia</>}</>}
        {restricted && " · Cambios que afectan al inventario en pausa."}
      </p>
      {count && <span aria-hidden="true" className="size-2 rounded-full bg-[#946A20] motion-safe:animate-pulse" />}
      {count && <span className="text-cw-caption tabular-nums">{count[0]} de {count[1]} carpetas</span>}
      {showCancel && <Button variant="outline" size="compact" disabled={active.cancelling}
        aria-label={`Cancelar análisis de ${clientName}`} onClick={() => scan.cancel(active.client)}>Cancelar</Button>}
      {active.cancelError && <p role="alert" className="basis-full text-cw-caption text-cw-status-danger">{active.cancelError}</p>}
    </div>
  </section>;
}
