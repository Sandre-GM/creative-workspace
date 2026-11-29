import type { Job } from "./JobState";
import type { Scope } from "./Scopes";

export type HistoryMode = "day" | "scope";
export type HistoryGroup =
  | { kind: "day"; id: string; jobs: Job[] }
  | { kind: "scope"; id: string; scope: Scope };

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function dateKey(day: string) {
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

export function indexWorkHistory(jobs: readonly Job[], scopes: readonly Scope[]) {
  const byJob = new Map<number, Job>();
  const associations = new Map<number, Set<number>>();
  const dayBuckets = new Map<string, Map<number, Job>>();
  const jobText = new Map<number, string[]>();

  for (const job of jobs) {
    byJob.set(job.id, job);
    const bucket = dayBuckets.get(job.day) ?? new Map<number, Job>();
    bucket.set(job.id, job);
    dayBuckets.set(job.day, bucket);
    jobText.set(job.id, [fold(job.name), ...dateTerms(dateKey(job.day)), String(job.id)]);
    const ids = associations.get(job.id) ?? new Set<number>();
    for (const id of job.scopes.split(",")) if (id) ids.add(Number(id));
    associations.set(job.id, ids);
  }

  const scopeText = new Map<number, { original: string; date: string[]; items: string[][] }>();
  for (const scope of scopes) {
    scopeText.set(scope.id, {
      original: fold(scope.original),
      date: scopeDateTerms(scope.created),
      items: scope.items.map((item) => {
        associations.get(item.job)?.add(scope.id);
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
  return { byJob, associations, days, byScope, jobText, scopeText };
}

export type HistoryIndex = ReturnType<typeof indexWorkHistory>;
export type HistoryResult = {
  group: HistoryGroup;
  count: number;
  matches: Set<number>;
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
    let groupMatch = false;
    let originalMatch = false;
    let count = 0;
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
      const seen = new Set<number>();
      scope.items.forEach((item, position) => {
        if (!includeRemoved && index.byJob.get(item.job)?.lifecycle === "removed") return;
        seen.add(item.job);
        if (matchesIdOrText(item.job, text.items[position])) matches.add(position);
      });
      count = seen.size;
    }
    if (!term || groupMatch || matches.size) results.push({ group, count, matches, groupMatch, originalMatch });
  }
  return results;
}
