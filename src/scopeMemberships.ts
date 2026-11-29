import { invoke } from "@tauri-apps/api/core";
import type { Scope } from "./Scopes";

export type ScopeMembership = {
  id: number;
  job: number;
  scope: number;
  started_at: string;
  ended_at: string | null;
  provenance: string;
  inferred: boolean;
};

export type MembershipEdit =
  | { operation: "associate"; destination: number }
  | { operation: "change"; expected: number; destination: number }
  | { operation: "unlink"; expected: number };

export function editScopeMembership(client: number, job: number, token: string, edit: MembershipEdit) {
  return invoke<{ closed: number | null; opened: number | null }>("edit_scope_membership", { client, job, token, edit });
}

export function scopeLabel(id: number, scope?: Scope) {
  if (!scope) return `Scope #${id}`;
  const context = scope.original.trim().replace(/\s+/g, " ") || scope.items[0]?.title || "";
  const summary = context.length > 72 ? `${context.slice(0, 72)}…` : context;
  return [`Scope #${id}`, new Date(scope.created).toLocaleDateString("es-MX"), summary].filter(Boolean).join(" · ");
}

export function membershipDates(period: ScopeMembership) {
  const format = (date: string) => new Date(date).toLocaleString("es-MX");
  const start = `Desde ${format(period.started_at)}${period.inferred ? " (fecha inferida en la migración)" : ""}`;
  return period.ended_at === null ? start : `${start} · Hasta ${format(period.ended_at)}`;
}
