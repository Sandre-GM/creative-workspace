export const productionLabels = {
  pending: "Pendiente",
  active: "En proceso",
  review: "En revisión",
  waiting: "En espera",
  finished: "Finalizado",
};
export const retentionLabels = {
  unspecified: "Sin decisión",
  keep: "Conservar archivos",
  protect: "Proteger permanentemente",
  review: "Revisar para futura limpieza",
  conflict: "Decisiones previas por resolver",
};
export const deliveryLabels = {
  none: "Sin entregar",
  delivered: "Entregado",
  verified: "Verificado",
};
export const availabilityLabels = {
  unchecked: "Por comprobar",
  available: "Disponible",
  missing: "Ruta no encontrada",
  unknown: "No se pudo comprobar",
  unlinked: "Sin carpeta",
};
export type Job = {
  source_id: number | null;
  relation_kind: "adjustment" | "based_on" | null;
  current_revision: number | null;
  close_rule: "verified" | "delivered" | "production";
  historical_delivery: "verified" | "delivered" | null;
  lifecycle: "current" | "archived" | "removed";
  priority: number | null;
  admin_notes: string;
  link_id: number | null;
  scopes: string;
  unverified: boolean;
  id: number;
  day: string;
  name: string;
  status: string;
  detail: string;
  folder: string | null;
  production: keyof typeof productionLabels;
  retention: keyof typeof retentionLabels;
  delivery: keyof typeof deliveryLabels;
  availability: keyof typeof availabilityLabels;
  checked_at: string | null;
};
export function folderLabel(job: Job) {
  return job.folder
    ? availabilityLabels[job.availability]
    : "Sin carpeta vinculada";
}
export function Badges({ job }: { job: Job }) {
  return (
    <div className="badges">
      <span data-tone={job.production}>
        ◷ Producción · {productionLabels[job.production]}
      </span>
      <span data-tone={job.delivery}>
        ↗ Entrega · {deliveryLabels[job.delivery]}
      </span>
      <span data-tone={job.availability}>
        ▣ Archivos · {folderLabel(job)}
        {job.retention !== "unspecified" &&
          " · " + retentionLabels[job.retention]}
      </span>
    </div>
  );
}
