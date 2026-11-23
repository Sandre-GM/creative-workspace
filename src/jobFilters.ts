import type { Job } from "./JobState";
export const defaults = {
  view: "active",
  query: "",
  production: "",
  delivery: "",
  local: "",
  from: "",
  to: "",
  scope: "",
  cleanup: false,
  lifecycle: "",
};
export type Filters = typeof defaults;
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function isClosed(j: Job) {
  return j.production === "finished" &&
      (j.close_rule === "production" ||
        (j.close_rule === "delivered"
          ? j.delivery !== "none"
          : j.delivery === "verified" && !j.unverified));
}
export function selectJobs(jobs: Job[], f: Filters) {
  const query = fold(f.query.trim());
  return jobs.filter((j) => {
    const done = isClosed(j);
    if (f.view === "archived" || f.view === "removed") {
      if (j.lifecycle !== f.view) return false;
    } else if (
      f.view !== "all" &&
      (j.lifecycle !== "current" || (f.view === "closed" ? !done : done))
    )
      return false;
    if (f.lifecycle && j.lifecycle !== f.lifecycle) return false;
    if (f.production && j.production !== f.production) return false;
    if (
      f.delivery === "any"
        ? j.delivery === "none"
        : f.delivery === "pending"
          ? !j.unverified
          : f.delivery && j.delivery !== f.delivery
    )
      return false;
    const local = j.folder ? j.availability : "unlinked";
    if (
      f.local === "absent"
        ? !["missing", "unlinked"].includes(local)
        : f.local && f.local !== local
    )
      return false;
    if (f.cleanup && j.retention !== "review") return false;
    if (f.scope && !j.scopes.split(",").includes(f.scope)) return false;
    const [month, day, year] = j.day.split("-");
    const iso = "20" + year + "-" + month + "-" + day;
    return (
      (!f.from || iso >= f.from) &&
      (!f.to || iso <= f.to) &&
      fold(j.name + " " + j.day + " #" + j.id).includes(query)
    );
  });
}
export const pageSize = 24;
export function pagination<T>(rows: T[], requested: number) {
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, requested), pages);
  return {
    page,
    pages,
    items: rows.slice((page - 1) * pageSize, page * pageSize),
  };
}
