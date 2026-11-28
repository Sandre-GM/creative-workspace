import { useId, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  availabilityLabels,
  deliveryLabels,
  productionLabels,
  folderLabel,
  type Job,
} from "./JobState";
import { defaults, pagination, selectJobs, type Filters } from "./jobFilters";
import type { Scope } from "./Scopes";

const lifecycleLabels = {
  current: "Vigente",
  archived: "Archivado",
  removed: "Retirado",
};
const viewGroups = [
  {
    label: "Vistas operativas",
    views: [
      ["active", "Por atender"],
      ["closed", "Cerrados"],
      ["all", "Todos"],
    ],
  },
  {
    label: "Vistas administrativas",
    views: [["archived", "Archivados"], ["removed", "Papelera"]],
  },
];
const dateLabel = (value: string) => value.split("-").reverse().join("/");
type AdvancedFilter = Exclude<keyof Filters, "view" | "query">;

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
  scopes,
  client,
  open,
  retry,
  restore,
  onError,
}: {
  jobs: Job[];
  scopes: Scope[];
  client: number;
  open: (id: number) => void;
  restore: (id: number) => void;
  retry: (id: number) => void;
  onError: (s: string) => void;
}) {
  const [filters, setFilters] = useState(defaults);
  const [requested, setPage] = useState(1);
  const [compact, setCompact] = useState(false);
  const panelId = useId();
  const filterButton = useRef<HTMLButtonElement>(null);
  const filtered = useMemo(() => selectJobs(jobs, filters), [jobs, filters]);
  const { page, pages, items } = pagination(filtered, requested);
  const selectFilters: {
    key: "production" | "delivery" | "local" | "scope" | "lifecycle";
    label: string;
    choices: Record<string, string>;
  }[] = [
    { key: "production", label: "Producción", choices: productionLabels },
    {
      key: "delivery",
      label: "Entrega",
      choices: {
        any: "Con entrega",
        none: "Sin entregar",
        pending: "Con verificaciones pendientes",
        verified: "Última verificada",
      },
    },
    {
      key: "local",
      label: "Copia local",
      choices: {
        ...availabilityLabels,
        absent: "Sin copia local (ausente o sin vínculo)",
      },
    },
  ];
  if (scopes.length) {
    selectFilters.push({
      key: "scope",
      label: "Scope",
      choices: Object.fromEntries(scopes.map(({ id }) => [id, "Scope #" + id])),
    });
  }
  if (filters.view === "all") {
    selectFilters.push({
      key: "lifecycle",
      label: "Registro",
      choices: lifecycleLabels,
    });
  }
  const activeFilters: { key: AdvancedFilter; label: string }[] = selectFilters
    .filter(({ key }) => filters[key])
    .map(({ key, label, choices }) => ({
      key,
      label: `${label}: ${choices[filters[key]]}`,
    }));
  if (filters.from) {
    activeFilters.push({ key: "from", label: `Desde ${dateLabel(filters.from)}` });
  }
  if (filters.to) {
    activeFilters.push({ key: "to", label: `Hasta ${dateLabel(filters.to)}` });
  }
  if (filters.cleanup) {
    activeFilters.push({ key: "cleanup", label: "Marcados para revisar limpieza" });
  }
  const hasCriteria = filters.query.trim().length > 0 || activeFilters.length > 0;

  function field<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((old) => ({ ...old, [key]: value }));
    setPage(1);
  }
  function action(command: string, args: Record<string, unknown>) {
    onError("");
    void invoke(command, { client, ...args }).catch((e) => onError(String(e)));
  }
  return (
    <div>
      <div className="actions jobViews">
        {viewGroups.map(({ label, views }) => (
          <div
            key={label}
            className="jobViewGroup"
            role="group"
            aria-label={label}
          >
            {views.map(([view, title]) => (
              <button
                key={view}
                className={filters.view === view ? "" : "secondary"}
                aria-pressed={filters.view === view}
                onClick={() => {
                  setFilters((old) => ({ ...old, view, lifecycle: "" }));
                  setPage(1);
                }}
              >
                {title}
              </button>
            ))}
          </div>
        ))}
        <button
          className="secondary layoutSwitch"
          aria-pressed={compact}
          onClick={() => setCompact(!compact)}
        >
          {compact ? "Ver tarjetas" : "Ver lista compacta"}
        </button>
      </div>
      <div className="jobControls">
        <label className="jobSearch">
          Buscar encargos por nombre, fecha o ID
          <input
            type="search"
            value={filters.query}
            onChange={(e) => field("query", e.target.value)}
          />
        </label>
        <button
          ref={filterButton}
          type="button"
          className="secondary jobFilterTrigger"
          popoverTarget={panelId}
        >
          Filtros{activeFilters.length > 0 && ` (${activeFilters.length})`}
        </button>
        <div
          id={panelId}
          className="jobFilterPanel"
          popover="auto"
          role="group"
          aria-label="Filtros de encargos"
        >
          <div className="filtergrid">
            {selectFilters.map(({ key, label, choices }) => (
              <Filter
                key={key}
                label={label}
                value={filters[key]}
                choices={choices}
                onChange={(value) => field(key, value)}
              />
            ))}
            <label>
              Desde
              <input
                type="date"
                value={filters.from}
                max={filters.to || undefined}
                onChange={(e) => field("from", e.target.value)}
              />
            </label>
            <label>
              Hasta
              <input
                type="date"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(e) => field("to", e.target.value)}
              />
            </label>
            <label className="jobCleanupFilter">
              <input
                type="checkbox"
                checked={filters.cleanup}
                onChange={(e) => field("cleanup", e.target.checked)}
              />{" "}
              Marcados para revisar limpieza
            </label>
          </div>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setFilters(({ view, query }) => ({ ...defaults, view, query }));
              setPage(1);
            }}
          >
            Restablecer filtros
          </button>
        </div>
      </div>
      {activeFilters.length > 0 && (
        <ul className="activeJobFilters" aria-label="Filtros activos">
          {activeFilters.map(({ key, label }) => (
            <li key={key}>
              <button
                type="button"
                className="secondary"
                aria-label={`Quitar filtro ${label}`}
                onClick={() => {
                  field(key, defaults[key]);
                  filterButton.current?.focus({ preventScroll: true });
                }}
              >
                {label} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="path" role="status">
        {filtered.length > 0
          ? `${filtered.length} ${filtered.length === 1 ? "encargo" : "encargos"} · Página ${page} de ${pages}`
          : hasCriteria
            ? "No hay encargos que coincidan. Cambia la búsqueda o quita un filtro."
            : jobs.length > 0 && "No hay encargos en esta vista."}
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
