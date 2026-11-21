import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  availabilityLabels,
  deliveryLabels,
  productionLabels,
  folderLabel,
  type Job,
} from "./JobState";
import { defaults, pagination, selectJobs, type Filters } from "./jobFilters";
const lifecycleLabels = {
  current: "Vigente",
  archived: "Archivado",
  removed: "Retirado",
};
function Filter({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: Record<string, string>;
  onChange: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Cualquiera</option>
        {Object.entries(choices).map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
export function JobBrowser({
  jobs,
  client,
  open,
  retry,
  restore,
  onError,
}: {
  jobs: Job[];
  client: number;
  open: (id: number) => void;
  restore: (id: number) => void;
  retry: (id: number) => void;
  onError: (s: string) => void;
}) {
  const [f, set] = useState(defaults),
    [requested, setPage] = useState(1),
    [compact, setCompact] = useState(false);
  const filtered = useMemo(() => selectJobs(jobs, f), [jobs, f]);
  const { page, pages, items } = pagination(filtered, requested);
  const scopes = useMemo(
    () =>
      Object.fromEntries(
        [
          ...new Set(jobs.flatMap((j) => j.scopes.split(",").filter(Boolean))),
        ].map((id) => [id, "Scope #" + id]),
      ),
    [jobs],
  );
  function field<K extends keyof Filters>(k: K, v: Filters[K]) {
    set((old) => ({ ...old, [k]: v }));
    setPage(1);
  }
  function action(command: string, args: Record<string, unknown>) {
    onError("");
    void invoke(command, { client, ...args }).catch((e) => onError(String(e)));
  }
  return (
    <div>
      <div className="actions">
        {[
          ["active", "Por atender"],
          ["closed", "Cerrados"],
          ["all", "Todos"],
          ["archived", "Archivados"],
          ["removed", "Papelera"],
        ].map(([v, l]) => (
          <button
            key={v}
            className={f.view === v ? "" : "secondary"}
            aria-pressed={f.view === v}
            onClick={() => {
              set({ ...f, view: v, lifecycle: "" });
              setPage(1);
            }}
          >
            {l}
          </button>
        ))}
        <button
          className="secondary layoutSwitch"
          aria-pressed={compact}
          onClick={() => setCompact(!compact)}
        >
          {compact ? "Ver tarjetas" : "Ver lista compacta"}
        </button>
      </div>
      <label>
        Buscar encargos por nombre, fecha o ID
        <input
          type="search"
          value={f.query}
          onChange={(e) => field("query", e.target.value)}
        />
      </label>
      <details>
        <summary>
          Filtros
          {Object.entries(f).some(
            ([k, v]) => !["view", "query"].includes(k) && v,
          )
            ? " activos"
            : ""}
        </summary>
        <div className="filtergrid">
          <Filter
            label="Producción"
            value={f.production}
            choices={productionLabels}
            onChange={(v) => field("production", v)}
          />
          <Filter
            label="Entrega"
            value={f.delivery}
            choices={{
              any: "Con entrega",
              none: "Sin entregar",
              pending: "Con verificaciones pendientes",
              verified: "Última verificada",
            }}
            onChange={(v) => field("delivery", v)}
          />
          <Filter
            label="Copia local"
            value={f.local}
            choices={{
              ...availabilityLabels,
              absent: "Sin copia local (ausente o sin vínculo)",
            }}
            onChange={(v) => field("local", v)}
          />
          <Filter
            label="Scope"
            value={f.scope}
            choices={scopes}
            onChange={(v) => field("scope", v)}
          />
          <label>
            Desde
            <input
              type="date"
              value={f.from}
              max={f.to || undefined}
              onChange={(e) => field("from", e.target.value)}
            />
          </label>
          <label>
            Hasta
            <input
              type="date"
              value={f.to}
              min={f.from || undefined}
              onChange={(e) => field("to", e.target.value)}
            />
          </label>
          {f.view === "all" && (
            <Filter
              label="Registro"
              value={f.lifecycle}
              choices={lifecycleLabels}
              onChange={(v) => field("lifecycle", v)}
            />
          )}
          <label>
            <input
              type="checkbox"
              checked={f.cleanup}
              onChange={(e) => field("cleanup", e.target.checked)}
            />{" "}
            Candidatos a revisión de limpieza
          </label>
          <button
            className="secondary"
            onClick={() => {
              set({ ...defaults, view: f.view });
              setPage(1);
            }}
          >
            Limpiar filtros
          </button>
        </div>
      </details>
      <p className="path" role="status">
        {filtered.length} encargos · Página {page} de {pages}
      </p>
      <div className={compact ? "compactjobs" : "jobgrid"}>
        {items.map((j) => (
          <article
            key={j.id}
            className="jobcard"
            data-production={j.production}
          >
            <div className="jobhead">
              <button
                id={"job-" + j.id}
                className="jobtitle"
                onClick={() => open(j.id)}
              >
                {j.name}
              </button>
              <span className="pill" data-tone={j.delivery}>
                {j.current_revision
                  ? "Rev. #" + j.current_revision + " · "
                  : ""}
                {deliveryLabels[j.delivery]}
              </span>
            </div>
            <p className="path">
              #{j.id} · {j.day}
              {j.priority ? " · P" + j.priority : ""}
              {j.lifecycle !== "current"
                ? " · " + lifecycleLabels[j.lifecycle]
                : ""}
            </p>
            <div className="badges">
              <span data-tone={j.production}>
                Producción · {productionLabels[j.production]}
              </span>
              <span data-tone={j.availability}>
                Archivos · {folderLabel(j)}
              </span>
              {j.retention !== "unspecified" && (
                <span>
                  {
                    {
                      keep: "Conservado",
                      protect: "Protegido",
                      review: "Revisar limpieza",
                      conflict: "Conservación por resolver",
                    }[j.retention]
                  }
                </span>
              )}
              {j.delivery === "verified" && j.unverified && (
                <span>Verificación anterior pendiente</span>
              )}
            </div>
            {j.detail && <small>{j.detail}</small>}
            <div className="actions jobactions">
              {j.lifecycle !== "current" && (
                <button className="secondary" onClick={() => restore(j.id)}>
                  Restaurar
                </button>
              )}
              {j.folder && j.availability === "available" && (
                <button
                  className="secondary"
                  onClick={() => action("open_job", { job: j.id })}
                >
                  Abrir carpeta
                </button>
              )}
              {j.link_id && (
                <button
                  className="secondary"
                  onClick={() =>
                    action("open_delivery", { job: j.id, id: j.link_id })
                  }
                >
                  {j.availability === "missing"
                    ? "Recuperar desde entrega"
                    : "Abrir entrega"}
                </button>
              )}
              {j.lifecycle === "current" &&
                ["error", "pending"].includes(j.status) && (
                  <button className="secondary" onClick={() => retry(j.id)}>
                    Reintentar carpeta
                  </button>
                )}
            </div>
          </article>
        ))}
      </div>
      {pages > 1 && (
        <div className="actions">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Anterior
          </button>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Siguiente
          </button>
        </div>
      )}
    </div>
  );
}
