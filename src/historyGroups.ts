import type { Job } from "./JobState";
import type { Scope } from "./Scopes";
import type { ScopeMembership } from "./scopeMemberships";

export type HistoryMode = "day" | "scope";
export type HistoryGroup =
  | { kind: "day"; id: string; jobs: Job[] }
  | { kind: "scope"; id: string; scope: Scope };

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function dateKey(day: string) {
  const [month, date, year] = day.split("-");
  return `${Number(year) < 70 ? "20" : "19"}${year}-${month}-${date}`;
}

function dateTerms(iso: string) {
  const [year, month, date] = iso.split("-");
  return [iso, `${month}-${date}-${year.slice(2)}`, `${date}/${month}/${year}`, `${Number(date)}/${Number(month)}/${year}`];
}

function scopeDateTerms(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return [value];
  const pad = (n: number) => String(n).padStart(2, "0");
  return dateTerms(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
}

export function indexWorkHistory(jobs: readonly Job[], scopes: readonly Scope[], periods: readonly ScopeMembership[]) {
  const byJob = new Map<number, Job>();
  const formerScopes = new Map<number, Set<number>>();
  const scopeJobs = new Map<number, Map<number, ScopeMembership[]>>();
  const periodText = new Map<number, string[]>();
  const dayBuckets = new Map<string, Map<number, Job>>();
  const jobText = new Map<number, string[]>();

  for (const job of jobs) {
    byJob.set(job.id, job);
    const bucket = dayBuckets.get(job.day) ?? new Map<number, Job>();
    bucket.set(job.id, job);
    dayBuckets.set(job.day, bucket);
    jobText.set(job.id, [fold(job.name), ...dateTerms(dateKey(job.day)), String(job.id)]);
  }

  for (const period of periods) {
    const records = scopeJobs.get(period.scope) ?? new Map<number, ScopeMembership[]>();
    const jobPeriods = records.get(period.job) ?? [];
    jobPeriods.push(period);
    records.set(period.job, jobPeriods);
    scopeJobs.set(period.scope, records);
    periodText.set(period.id, [
      ...scopeDateTerms(period.started_at),
      ...(period.ended_at ? scopeDateTerms(period.ended_at) : []),
    ]);
    if (period.ended_at !== null) {
      const previous = formerScopes.get(period.job) ?? new Set<number>();
      previous.add(period.scope);
      formerScopes.set(period.job, previous);
    }
  }

  const positions = new Map<number, number[]>();
  const scopeText = new Map<number, { original: string; date: string[]; items: string[][] }>();
  for (const scope of scopes) {
    scopeText.set(scope.id, {
      original: fold(scope.original),
      date: scopeDateTerms(scope.created),
      items: scope.items.map((item) => {
        const linked = positions.get(item.membership_id) ?? [];
        linked.push(item.position);
        positions.set(item.membership_id, linked);
        return [fold(item.title), fold(item.job_name), ...(jobText.get(item.job) ?? [String(item.job)]),
          ...(item.added_at ? scopeDateTerms(item.added_at) : [])];
      }),
    });
  }

  const days: HistoryGroup[] = [...dayBuckets]
    .map(([id, bucket]) => ({ kind: "day" as const, id, jobs: [...bucket.values()] }))
    .sort((a, b) => dateKey(b.id).localeCompare(dateKey(a.id)));
  const byScope: HistoryGroup[] = [...scopes]
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created) || b.id - a.id)
    .map((scope) => ({ kind: "scope", id: String(scope.id), scope }));
  return { byJob, formerScopes, scopeJobs, positions, days, byScope, jobText, scopeText, periodText };
}

export type HistoryIndex = ReturnType<typeof indexWorkHistory>;
export type HistoryResult = {
  group: HistoryGroup;
  count: number;
  activeCount: number;
  matches: Set<number>;
  itemMatches: Set<number>;
  groupMatch: boolean;
  originalMatch: boolean;
};

export function searchWorkHistory(index: HistoryIndex, mode: HistoryMode, query: string, includeRemoved: boolean) {
  const term = fold(query.trim());
  const exactId = /^#\d+$/.test(term) ? Number(term.slice(1)) : null;
  const contains = (fields: string[]) => term !== "" && fields.some((field) => field.includes(term));
  const matchesIdOrText = (id: number, fields: string[]) => exactId === null ? contains(fields) : id === exactId;
  const results: HistoryResult[] = [];
  for (const group of mode === "day" ? index.days : index.byScope) {
    const matches = new Set<number>();
    const itemMatches = new Set<number>();
    let groupMatch = false;
    let originalMatch = false;
    let count = 0;
    let activeCount = 0;
    if (group.kind === "day") {
      groupMatch = contains(dateTerms(dateKey(group.id)));
      for (const job of group.jobs) {
        if (!includeRemoved && job.lifecycle === "removed") continue;
        count++;
        if (matchesIdOrText(job.id, index.jobText.get(job.id)!)) matches.add(job.id);
      }
      if (!count) continue;
    } else {
      const { scope } = group;
      const text = index.scopeText.get(scope.id)!;
      originalMatch = term !== "" && text.original.includes(term);
      groupMatch = originalMatch || matchesIdOrText(scope.id, [`scope #${scope.id}`, ...text.date]);
      for (const [job, periods] of index.scopeJobs.get(scope.id) ?? []) {
        if (!includeRemoved && index.byJob.get(job)?.lifecycle === "removed") continue;
        count++;
        if (periods.some((period) => period.ended_at === null)) activeCount++;
        if (matchesIdOrText(job, index.jobText.get(job) ?? [String(job)]) ||
          (exactId === null && term && periods.some(({ id }) => contains(index.periodText.get(id)!)))) matches.add(job);
      }
      scope.items.forEach((item, indexInScope) => {
        if (!includeRemoved && index.byJob.get(item.job)?.lifecycle === "removed") return;
        if (matchesIdOrText(item.job, text.items[indexInScope])) {
          itemMatches.add(item.position);
          matches.add(item.job);
        }
      });
    }
    if (!term || groupMatch || matches.size) results.push({ group, count, activeCount, matches, itemMatches, groupMatch, originalMatch });
  }
  return results;
}
