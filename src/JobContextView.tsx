import { availabilityLabels, deliveryLabels, productionLabels, type Job } from "./JobState";
import { deriveJobContext, type JobContext } from "./jobContext";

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

export function JobSituation({ context }: { context: JobContext }) {
  const label = situationLabels[context.situation];
  return (
    <div className="jobSituation">
      {context.administrative ? (
        <>
          <strong data-lifecycle={context.administrative}>
            {context.administrative === "archived" ? "Archivado" : "Papelera administrativa"}
          </strong>
          <small>Situación registrada · {label}</small>
        </>
      ) : <strong>{label}</strong>}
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

export function JobContextSummary({ job }: { job: Job }) {
  const context = deriveJobContext(job);
  return (
    <div className="jobContextSummary">
      <JobSituation context={context} />
      <JobCurrentDelivery delivery={context.delivery} />
      <JobLocalContext local={context.local} />
      <JobContextNotices context={context} />
    </div>
  );
}
