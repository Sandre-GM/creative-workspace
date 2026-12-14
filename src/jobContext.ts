import type { Job } from "./JobState";
import { isClosed } from "./jobFilters";

export function deriveJobContext(job: Job) {
  const closed = isClosed(job);
  const administrative = job.lifecycle === "current" ? null : job.lifecycle;
  const situation = closed
    ? "closed"
    : job.production !== "finished"
      ? job.production
      : job.delivery === "none"
        ? "needsDelivery"
        : job.delivery === "delivered"
          ? "needsVerification"
          : "remainingVerifications";

  const availability = job.folder ? job.availability : "unlinked";
  const local = job.status === "error"
    ? { kind: "creationError", warning: true, detail: job.detail } as const
    : job.status === "pending"
      ? { kind: "creationPending", warning: false } as const
      : {
          kind: availability,
          warning: availability === "unknown" || (availability === "missing" && administrative === null),
        };

  const verification = !job.unverified
    ? null
    : job.close_rule !== "verified"
      ? "optional"
      : situation === "needsVerification" || situation === "remainingVerifications"
        ? null
        : administrative === null ? "required" : "recorded";

  return {
    situation,
    administrative,
    delivery: { state: job.delivery, revision: job.current_revision },
    local,
    verification,
    retention: job.retention === "keep" || job.retention === "unspecified" ||
      (availability === "cleaned" && job.retention === "review")
      ? null
      : job.retention,
  } as const;
}

export type JobContext = ReturnType<typeof deriveJobContext>;

export function deliveryCycleLabel(revision: number | null, currentRevision: number | null) {
  const cycle = revision === currentRevision ? "Ciclo vigente" : "Entrega histórica";
  return `${cycle} · ${revision === null ? "Encargo original" : `Revisión #${revision}`}`;
}
