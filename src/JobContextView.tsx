import { Archive, Circle, CircleCheck, CirclePlay, Clock3, MessageSquare, Package, Trash2 } from "lucide-react";
import { availabilityLabels, deliveryLabels, productionLabels, type Job } from "./JobState";
import { deriveJobContext, type JobContext } from "./jobContext";
import { Icon } from "./ui/Icon";

const situationLabels = {
  ...productionLabels,
  needsDelivery: "Pendiente de entrega",
  needsVerification: "Pendiente de verificar",
  remainingVerifications: "Verificaciones pendientes",
  closed: "Cerrado",
};
const localLabels = {
  ...availabilityLabels,
  unlinked: "Sin carpeta vinculada",
  creationPending: "Creación de carpeta pendiente",
  creationError: "Error al crear la carpeta",
};

const situationVisuals = {
  pending: [Circle, "text-cw-status-neutral"],
  active: [CirclePlay, "text-cw-status-progress"],
  review: [MessageSquare, "text-cw-status-review"],
  waiting: [Clock3, "text-cw-status-warning"],
  finished: [CircleCheck, "text-cw-status-success"],
  needsDelivery: [Package, "text-cw-status-warning"],
  needsVerification: [Clock3, "text-cw-status-warning"],
  remainingVerifications: [Clock3, "text-cw-status-warning"],
  closed: [CircleCheck, "text-cw-status-success"],
} as const;

export function JobSituation({ context, illustrated = false }: { context: JobContext; illustrated?: boolean }) {
  const label = situationLabels[context.situation];
  const [symbol, color] = situationVisuals[context.situation];
  return (
    <div className="jobSituation">
      {context.administrative ? (
        <>
          <strong data-lifecycle={context.administrative} className={illustrated ? "jobSituationLabel" : undefined}>
            {illustrated && <Icon icon={context.administrative === "archived" ? Archive : Trash2} size={16} />}
            {context.administrative === "archived" ? "Archivado" : "Papelera administrativa"}
          </strong>
          <small>Situación registrada · {label}</small>
        </>
      ) : (
        <strong className={illustrated ? `jobSituationLabel ${color}` : undefined}>
          {illustrated && <Icon icon={symbol} size={16} />}
          {label}
        </strong>
      )}
    </div>
  );
}

export function JobCurrentDelivery({ delivery }: { delivery: JobContext["delivery"] }) {
  return (
    <span className="pill jobCurrentDelivery" data-tone={delivery.state} title="Entrega del ciclo vigente">
      <span className="jobDeliveryCycle">
        {delivery.revision === null ? "Original" : `Revisión #${delivery.revision}`}
      </span>
      <span> · {deliveryLabels[delivery.state]}</span>
    </span>
  );
}

export function JobLocalContext({ local }: { local: JobContext["local"] }) {
  if (local.kind === "available") return null;
  return (
    <span className="jobLocalContext" data-warning={local.warning || undefined}>
      {localLabels[local.kind]}
      {local.detail && <small>{local.detail}</small>}
    </span>
  );
}

export function JobContextNotices({ context }: { context: JobContext }) {
  const { retention, verification } = context;
  if (!retention && !verification) return null;
  return (
    <div className="jobContextNotices">
      {verification === "required" && <span data-warning>Verificación pendiente en el ciclo vigente</span>}
      {verification === "recorded" && <span>Verificación sin registrar en este ciclo</span>}
      {verification === "optional" && <span>Verificación manual opcional para el cierre</span>}
      {retention === "protect" && <strong className="jobProtection">Protección permanente</strong>}
      {retention === "review" && <span>Revisar para futura limpieza</span>}
      {retention === "conflict" && <span data-warning>Conservación por resolver</span>}
    </div>
  );
}

export function JobContextSummary({ job, illustrated = false }: { job: Job; illustrated?: boolean }) {
  const context = deriveJobContext(job);
  return (
    <div className="jobContextSummary">
      <JobSituation context={context} illustrated={illustrated} />
      <JobCurrentDelivery delivery={context.delivery} />
      <JobLocalContext local={context.local} />
      <JobContextNotices context={context} />
    </div>
  );
}
