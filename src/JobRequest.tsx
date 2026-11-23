import { useState } from "react";
import { type Job } from "./JobState";
import { isClosed } from "./jobFilters";

export const requestLabels = {
  new: "Trabajo nuevo",
  adjustment: "Ajuste de trabajo anterior",
  based_on: "Basado en trabajo anterior",
};
export type RequestKind = keyof typeof requestLabels;

export function SourcePicker({jobs, kind, value, onChange}: {
  jobs: Job[]; kind: RequestKind | "linked"; value: number | null;
  onChange: (id: number | null) => void;
}) {
  const [query, setQuery] = useState("");
  const normalize = (v: string) => v.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  const choices = jobs.filter(j =>
    (kind === "linked" ? j.lifecycle === "current" : j.lifecycle !== "removed") &&
    (kind !== "adjustment" || isClosed(j)) &&
    (value === j.id || normalize(j.name + " #" + j.id + " " + j.day).includes(normalize(query.trim())))
  );
  return <>
    <label>Buscar encargo de este cliente
      <input value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    <label>{kind === "linked" ? "Encargo vinculado" : "Trabajo de origen"}
      <select required value={value ?? ""} onChange={e => onChange(Number(e.target.value) || null)}>
        <option value="">Seleccionar encargo…</option>
        {choices.map(j => <option key={j.id} value={j.id}>{j.name} · {j.day} · #{j.id}</option>)}
      </select>
    </label>
    {!choices.length && <p>{kind === "adjustment" ? "No hay encargos cerrados que coincidan." : "Sin coincidencias."}</p>}
  </>;
}
