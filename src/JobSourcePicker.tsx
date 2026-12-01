import { useState } from "react";
import { isClosed } from "./jobFilters";
import type { RequestKind } from "./JobRequest";
import type { Job } from "./JobState";
import { Combobox } from "./ui/Combobox";

const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function JobSourcePicker({ jobs, kind, value, onChange }: {
  jobs: Job[];
  kind: RequestKind | "linked";
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const eligible = jobs.filter(job =>
    (kind === "linked" ? job.lifecycle === "current" : job.lifecycle !== "removed")
    && (kind !== "adjustment" || isClosed(job)),
  );
  const selected = eligible.find(job => job.id === value);
  const label = (job: Job) => `${job.name} · ${job.day} · #${job.id}`;
  const terms = normalize(query ?? "").trim();
  return (
    <Combobox
      label={kind === "linked" ? "Encargo vinculado" : "Trabajo de origen"}
      description={kind === "adjustment" ? "Selecciona un encargo cerrado de este cliente." : undefined}
      query={query ?? (selected ? label(selected) : "")}
      value={selected ? String(selected.id) : null}
      required
      inlineOptions
      options={eligible.filter(job => normalize(label(job)).includes(terms))
        .map(job => ({ value: String(job.id), label: label(job) }))}
      onQueryChange={text => { setQuery(text); onChange(null); }}
      onSelect={option => { setQuery(null); onChange(Number(option.value)); }}
    />
  );
}
