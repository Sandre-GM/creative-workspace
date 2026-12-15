import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { LayoutGrid, Link, List, Search, SlidersHorizontal } from "lucide-react";
import { FolderActions, useOpenDelivery } from "./JobAccess";
import { Tooltip } from "./ui/Tooltip";
import {
  availabilityLabels,
  productionLabels,
  type Job,
} from "./JobState";
import { deriveJobContext } from "./jobContext";
import { JobContextNotices, JobCurrentDelivery, JobLocalContext, JobSituation } from "./JobContextView";
import { defaults, pagination, selectJobs, type Filters } from "./jobFilters";
import type { Scope } from "./Scopes";
import { Button, IconButton } from "./ui/Button";
import { Checkbox, FormField, Select, TextInput } from "./ui/FormField";
import { Icon } from "./ui/Icon";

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
    <FormField label={label}>
      {field => <Select {...field} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Cualquiera</option>
        {Object.entries(choices).map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </Select>}
    </FormField>
  );
}
export function JobBrowser({
  jobs,
  scopes,
  client,
  open,
  retry,
  mutationBlocked,
  restore,
  hidden,
  context,
  headerAction,
}: {
  jobs: Job[];
  scopes: Scope[];
  client: number;
  open: (id: number) => void;
  restore: (id: number) => void;
  retry: (id: number) => void;
  mutationBlocked: boolean;
  hidden: boolean;
  context: ReactNode;
  headerAction: ReactNode;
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
  const openDelivery = useOpenDelivery();
  return (
    <div className="jobBrowser">
      <div className="jobSectionHeading cw-ui mb-3 flex flex-wrap items-center gap-3 bg-transparent" hidden={hidden}>
        <h2 id="jobs-heading" tabIndex={-1} className="me-auto text-cw-page">Encargos</h2>
        <div className="jobSearch min-w-0 basis-72">
          <FormField label={<span className="sr-only">Buscar encargos por nombre, fecha o ID</span>}>
            {binding => (
              <div className="relative">
                <Icon icon={Search} size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-cw-text-secondary" />
                <TextInput {...binding} type="search" className="rounded-cw-full ps-9"
                  placeholder="Buscar encargos…" value={filters.query}
                  onChange={event => field("query", event.target.value)} />
              </div>
            )}
          </FormField>
        </div>
        {headerAction}
      </div>
      {context}
      <div className="cw-ui grid gap-3 bg-transparent" hidden={hidden}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="jobViews flex flex-wrap items-center gap-2">
        {viewGroups.map(({ label, views }) => (
          <div
            key={label}
            className="jobViewGroup flex flex-wrap gap-1 rounded-cw-full bg-cw-surface-secondary p-1"
            role="group"
            aria-label={label}
          >
            {views.map(([view, title]) => (
              <Button
                key={view}
                variant="ghost"
                size="compact"
                className="aria-pressed:bg-cw-surface-selected"
                aria-pressed={filters.view === view}
                onClick={() => {
                  setFilters((old) => ({ ...old, view, lifecycle: "" }));
                  setPage(1);
                }}
              >
                {title}
              </Button>
            ))}
          </div>
        ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Presentación de encargos" className="flex gap-1 rounded-cw-full bg-cw-surface-secondary p-1">
            <IconButton icon={LayoutGrid} label="Ver tarjetas" aria-pressed={!compact}
              className="aria-pressed:bg-cw-surface-selected" onClick={() => setCompact(false)} />
            <IconButton icon={List} label="Ver lista compacta" aria-pressed={compact}
              className="aria-pressed:bg-cw-surface-selected" onClick={() => setCompact(true)} />
          </div>
        <Button
          ref={filterButton}
          variant="outline"
          size="compact"
          icon={SlidersHorizontal}
          className="jobFilterTrigger"
          popoverTarget={panelId}
        >
          Filtros{activeFilters.length > 0 && ` (${activeFilters.length})`}
        </Button>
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
            <FormField label="Desde">
              {binding => <TextInput {...binding}
                type="date"
                value={filters.from}
                max={filters.to || undefined}
                onChange={(e) => field("from", e.target.value)}
              />}
            </FormField>
            <FormField label="Hasta">
              {binding => <TextInput {...binding}
                type="date"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(e) => field("to", e.target.value)}
              />}
            </FormField>
            <div className="jobCleanupFilter">
              <Checkbox
                checked={filters.cleanup}
                onChange={(e) => field("cleanup", e.target.checked)}
              >Marcados para revisar limpieza</Checkbox>
            </div>
          </div>
          <Button
            variant="outline"
            size="compact"
            onClick={() => {
              setFilters(({ view, query }) => ({ ...defaults, view, query }));
              setPage(1);
            }}
          >
            Restablecer filtros
          </Button>
        </div>
      </div>
      </div>
      {activeFilters.length > 0 && (
        <ul className="activeJobFilters" aria-label="Filtros activos">
          {activeFilters.map(({ key, label }) => (
            <li key={key}>
              <Button
                variant="secondary"
                size="compact"
                aria-label={`Quitar filtro ${label}`}
                onClick={() => {
                  field(key, defaults[key]);
                  filterButton.current?.focus({ preventScroll: true });
                }}
              >
                {label} <span aria-hidden="true">×</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-cw-caption text-cw-text-secondary" role="status">
        {filtered.length > 0
          ? `${filtered.length} ${filtered.length === 1 ? "encargo" : "encargos"} · Página ${page} de ${pages}`
          : hasCriteria
            ? "No hay encargos que coincidan. Cambia la búsqueda o quita un filtro."
            : jobs.length > 0 && "No hay encargos en esta vista."}
      </p>
      <div className={compact ? "compactjobs" : "jobgrid"}>
        {items.map((j) => {
          const context = deriveJobContext(j);
          return (
            <article
              key={j.id}
              className="jobcard min-w-0 rounded-cw-lg border border-cw-border-subtle bg-cw-surface-primary p-4"
              data-production={j.production}
            >
              <div className="jobcard-content">
                <div className="jobhead">
                  <button
                    id={"job-" + j.id}
                    className="jobtitle cursor-pointer text-cw-subheading"
                    onClick={() => open(j.id)}
                  >
                    {j.name}
                  </button>
                  <p className="jobmeta text-cw-caption text-cw-text-secondary">
                    #{j.id} · {j.day}
                    {j.priority && <> · <strong>P{j.priority}</strong></>}
                  </p>
                  {compact && <>
                    <JobLocalContext local={context.local} />
                    <JobContextNotices context={context} />
                  </>}
                </div>
                <JobCurrentDelivery delivery={context.delivery} />
                <JobSituation context={context} illustrated />
                {!compact && <>
                  <JobLocalContext local={context.local} />
                  <JobContextNotices context={context} />
                </>}
              </div>
              <div className="jobactions flex flex-wrap items-center gap-2">
                {j.lifecycle !== "current" && (
                  <Button size="compact" variant="outline" disabled={mutationBlocked} onClick={() => restore(j.id)}>
                    Restaurar
                  </Button>
                )}
                {j.folder && j.availability === "available" && (
                  <FolderActions client={client} target={{ kind: "job", job: j.id }} observation={j.checked_at} adaptive={compact} />
                )}
                {j.link_id && (
                  <div className="jobDeliveryAccess">
                    {compact ? <Tooltip text="Abrir último enlace registrado" align="end">{() =>
                      <Button icon={Link} size="compact" variant="outline" aria-label="Abrir último enlace registrado"
                        className="compact-delivery-open" onClick={() => void openDelivery(client, j.id, j.link_id!)}>
                        <span className="compact-action-label">Abrir último enlace registrado</span>
                      </Button>
                    }</Tooltip> : <Button
                      icon={Link}
                      size="compact"
                      variant="outline"
                      onClick={() => void openDelivery(client, j.id, j.link_id!)}
                    >
                      Abrir último enlace registrado
                    </Button>}
                    {context.local.kind === "missing" && <small>Consultar para intentar recuperar archivos</small>}
                  </div>
                )}
                {j.lifecycle === "current" &&
                  ["error", "pending"].includes(j.status) && (
                    <Button size="compact" variant="outline" disabled={mutationBlocked} onClick={() => retry(j.id)}>
                      Reintentar carpeta
                    </Button>
                  )}
              </div>
            </article>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="compact" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Anterior
          </Button>
          <Button variant="outline" size="compact" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Siguiente
          </Button>
        </div>
      )}
      </div>
    </div>
  );
}
