import { useMemo, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, ChevronLeft, ChevronRight, FolderOpen, Link2, Search } from "lucide-react";
import { DeliveryLink, openDelivery, openJobFolder, type DeliveryReference } from "./JobAccess";
import type { Job } from "./JobState";
import { JobContextSummary } from "./JobContextView";
import { deliveryCycleLabel } from "./jobContext";
import { requestLabels } from "./JobRequest";
import { pageSize, pagination } from "./jobFilters";
import type { Scope } from "./Scopes";
import { dateKey, indexWorkHistory, searchWorkHistory, type HistoryIndex, type HistoryMode, type HistoryResult } from "./historyGroups";
import { membershipDates, type ScopeMembership } from "./scopeMemberships";
import { Button, IconButton } from "./ui/Button";
import { Checkbox, TextInput } from "./ui/FormField";
import { InlineAlert, LoadingIndicator } from "./ui/Feedback";
import { Icon } from "./ui/Icon";
import { SegmentedControl } from "./ui/SegmentedControl";

export type HistoryEntry = { scope: number | null };
type OpenJob = (id: number, scope: number | null, trigger: HTMLElement) => void;
type OpenScope = (id: number, trigger: HTMLElement) => void;
type Criteria = { query: string; includeRemoved: boolean; page: number; selected: string | null };
const initial: Criteria = { query: "", includeRemoved: false, page: 1, selected: null };
const shortDate = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric" });
const longDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "long" });
const dayDate = (day: string) => new Date(`${dateKey(day)}T12:00:00`);
const formatDate = (date: Date, formatter: Intl.DateTimeFormat, fallback: string) =>
  Number.isNaN(date.getTime()) ? fallback : formatter.format(date);
const scopeDate = (scope: Scope) => formatDate(new Date(scope.created), shortDate, scope.created);
const panel = "min-w-0 rounded-cw-lg border border-cw-border-subtle bg-cw-surface-primary";
const caption = "text-cw-caption text-cw-text-secondary";
const disclosure = "cursor-pointer text-cw-label text-cw-brand-text";
const titleLink = "jobtitle cursor-pointer rounded-cw-xs";
const rowList = "@container grid divide-y divide-cw-border-divider border-t border-cw-border-divider";
const historyRow = "grid min-w-0 gap-1 px-2 py-2 data-[match=true]:rounded-cw-md data-[match=true]:bg-cw-surface-selected data-[match=true]:shadow-[inset_0_0_0_1px_var(--color-cw-brand-primary)]";
const rowActions = "col-start-2 row-start-1 flex items-start justify-end @min-[560px]:col-start-3";
const modes = [{ value: "day", label: "Por jornada" }, { value: "scope", label: "Por scope" }] as const;
const jobCount = (count: number) => `${count} ${count === 1 ? "encargo" : "encargos"}`;
const historyCount = ({ group, count, activeCount }: HistoryResult) => group.kind === "day" || count === 0
  ? jobCount(count)
  : `${jobCount(count)} · ${activeCount} ${activeCount === 1 ? "vigente" : "vigentes"}${count > activeCount ? ` · ${count - activeCount} solo con periodos anteriores` : ""}`;

function Match() {
  return <mark className="w-fit rounded-cw-xs bg-cw-surface-secondary px-1.5 text-cw-caption text-cw-brand-text">Coincidencia</mark>;
}

function RowMatch({ matched }: { matched: boolean }) {
  return matched ? <Match /> : <span aria-hidden="true" className="invisible px-1.5 text-cw-caption before:content-['Coincidencia']" />;
}

function HistoryLinks({ client, job, folderAction }: { client: number; job: Job; folderAction: ReactNode }) {
  const [links, setLinks] = useState<(DeliveryReference & { url: string })[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setExpanded(!expanded);
    if (expanded) return;
    setError("");
    setLoading(true);
    try {
      const { deliveries } = await invoke<{ deliveries: DeliveryReference[] }>("job_detail", { client, job: job.id });
      setLinks(deliveries.filter((entry): entry is DeliveryReference & { url: string } => Boolean(entry.url)));
    } catch (e) {
      setLinks(null);
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className={rowActions}>
        {folderAction}
        <IconButton label={expanded ? "Ocultar enlaces" : "Ver enlaces de entrega"} icon={Link2} tooltipAlign="end"
          aria-expanded={expanded} disabled={loading} onClick={() => void toggle()} />
      </div>
      {expanded && (
        <div className="historyLinks col-span-full grid min-w-0 gap-2">
          {loading && <div role="status" className="flex items-center gap-2"><LoadingIndicator /> Cargando enlaces…</div>}
          {error && <InlineAlert tone="danger" title={error} urgent />}
          {links?.length === 0 && !loading && <p>Sin enlaces registrados.</p>}
          {!loading && links?.map((link) => (
            <div key={link.id} className="grid gap-1 border-t border-cw-border-divider pt-2" data-history-delivery={link.id}>
              <p className={caption}>Entrega #{link.id} · {deliveryCycleLabel(link.revision, job.current_revision)}</p>
              <DeliveryLink styled url={link.url} open={() => {
                setError("");
                void openDelivery(client, job.id, link.id).catch((e) => setError(String(e)));
              }} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function HistoryJob({ job, client, scope, formerScopes, source, association, periods, matched, onOpenJob, onOpenScope }: {
  job: Job;
  client: number;
  scope: number | null;
  formerScopes?: ReadonlySet<number>;
  source?: Job;
  association?: string;
  periods?: ReactNode;
  matched: boolean;
  onOpenJob: OpenJob;
  onOpenScope: OpenScope;
}) {
  const [error, setError] = useState("");
  const activeScopes = job.scopes ? job.scopes.split(",").map(Number) : [];
  const folderAction = job.folder && job.availability === "available" ? (
    <IconButton label="Abrir carpeta" icon={FolderOpen} tooltipAlign="end" onClick={() => {
      setError("");
      void openJobFolder(client, job.id).catch((e) => setError(String(e)));
    }} />
  ) : null;
  return (
    <div className="historyJobRow grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1">
      <div className="grid min-w-0 justify-items-start gap-0.5">
        <button type="button" className={`${titleLink} historyJobTitle inline-flex max-w-full items-start gap-1 text-cw-subheading`}
          aria-label={`${job.name} (#${job.id})`} onClick={(event) => onOpenJob(job.id, scope, event.currentTarget)}>
          <span className="min-w-0">{job.name}</span>
          <Icon icon={ChevronRight} size={16} className="mt-1 text-cw-brand-text" />
        </button>
        <p className={`flex flex-wrap gap-x-2 ${caption}`}>
          <span>#{job.id}{job.priority ? ` · P${job.priority}` : ""}{association && ` · ${association}`}</span>
          <RowMatch matched={matched} />
        </p>
        {scope === null && <>
          {activeScopes.length ? <div className={`flex flex-wrap items-baseline gap-x-2 ${caption}`}>
            <span>Scopes vigentes</span>
            {activeScopes.map((id) => <button type="button" key={id} id={`history-job-${job.id}-scope-${id}`} className="cursor-pointer rounded-cw-xs text-cw-brand-text hover:underline"
              onClick={(event) => onOpenScope(id, event.currentTarget)}>Scope #{id}</button>)}
          </div> : <p className={caption}>{formerScopes?.size ? "Sin scopes vigentes" : "Encargo independiente"}</p>}
          {!!formerScopes?.size && <div className={`flex flex-wrap items-baseline gap-x-2 ${caption}`}>
            <span>Scopes anteriores</span>
            {[...formerScopes].sort((a, b) => a - b).map((id) => <button type="button" key={id} id={`history-job-${job.id}-former-scope-${id}`} className="cursor-pointer rounded-cw-xs text-cw-brand-text hover:underline"
              onClick={(event) => onOpenScope(id, event.currentTarget)}>Scope #{id}</button>)}
          </div>}
        </>}
        {job.source_id !== null && job.source_id !== undefined && (
          <p className={caption}>
            {job.relation_kind === "adjustment" ? "Ajuste de" : "Basado en"}{" "}
            {source ? <button type="button" className={titleLink} onClick={(event) => onOpenJob(source.id, scope, event.currentTarget)}>{source.name} (#{source.id})</button> : `encargo #${job.source_id}`}
          </p>
        )}
        {periods}
      </div>
      <JobContextSummary job={job} illustrated />
      {job.link_id !== null ? <HistoryLinks client={client} job={job} folderAction={folderAction} />
        : folderAction && <div className={rowActions}>{folderAction}</div>}
      {error && <div className="col-span-full"><InlineAlert tone="danger" title={error} urgent /></div>}
    </div>
  );
}

function HistoryDetail({ result, index, includeRemoved, client, onOpenJob, onOpenScope, renderAddition }: {
  result: HistoryResult;
  index: HistoryIndex;
  includeRemoved: boolean;
  client: number;
  onOpenJob: OpenJob;
  onOpenScope: OpenScope;
  renderAddition: (scope: Scope) => ReactNode;
}) {
  const { group, matches, itemMatches, originalMatch, groupMatch, count } = result;
  const visibleJob = (job?: Job) => includeRemoved || job?.lifecycle !== "removed";
  const renderJob = (job: Job, scope: number | null, association?: string, periods?: ReactNode) => {
    const source = index.byJob.get(job.source_id ?? -1);
    return <HistoryJob job={job} client={client} scope={scope} source={visibleJob(source) ? source : undefined}
      formerScopes={index.formerScopes.get(job.id)} association={association} periods={periods} matched={matches.has(job.id)} onOpenJob={onOpenJob} onOpenScope={onOpenScope} />;
  };

  if (group.kind === "day") return (
    <article id="history-detail" data-history-day={group.id} className={`${panel} grid gap-3 p-3 sm:p-4`}>
      <header>
        <h3 className="text-cw-heading">{formatDate(dayDate(group.id), longDate, group.id)}</h3>
        <p className={caption}>{jobCount(count)}</p>
      </header>
      <ul className={rowList}>
        {group.jobs.filter(visibleJob).map((job) => (
          <li key={job.id} data-history-job={job.id} data-match={matches.has(job.id)} className={historyRow}>
            {renderJob(job, null)}
          </li>
        ))}
      </ul>
    </article>
  );

  const { scope } = group;
  const records = index.scopeJobs.get(scope.id);
  const items = scope.items.filter((item) => visibleJob(index.byJob.get(item.job)));
  const relatedDays = new Set<string>();
  for (const id of records?.keys() ?? []) {
    const job = index.byJob.get(id);
    if (job && visibleJob(job)) relatedDays.add(job.day);
  }
  return (
    <article id="history-detail" data-scope-id={scope.id} className={`${panel} grid gap-3 p-3 sm:p-4`}>
      <header>
        <h3 className="text-cw-heading">Scope #{scope.id}</h3>
        <p className={caption}>{historyCount(result)} · {scopeDate(scope)} {groupMatch && !originalMatch && <Match />}</p>
      </header>
      {(scope.original || items.length > 0) && (
        <div className="grid gap-2 rounded-cw-md bg-cw-surface-secondary p-3">
          {scope.original && <>
            <h4 className="text-cw-subheading">Instrucciones originales {originalMatch && <Match />}</h4>
            <pre className="font-cw text-cw-body wrap-anywhere whitespace-pre-wrap">{scope.original}</pre>
          </>}
          {items.length > 0 && <details open={itemMatches.size > 0 ? true : undefined}>
            <summary className={disclosure}>Elementos documentales del scope</summary>
            <ol className="mt-2 grid list-decimal gap-2 ps-6">
              {items.map((item) => <li key={item.position} value={item.position + 1}>
                <strong className="text-cw-label">{item.title}</strong> {itemMatches.has(item.position) && <Match />}
                <p className={caption}>
                  {item.job_name} (#{item.job}) · {item.priority ? `P${item.priority}` : "Sin prioridad"} · {item.kind === "revision" ? "Revisión histórica" : item.kind === "linked" ? "Vinculado" : requestLabels[item.kind as keyof typeof requestLabels] ?? "Nuevo"}
                  {item.added_at && ` · Incorporado ${new Date(item.added_at).toLocaleString("es-MX")}`}
                </p>
              </li>)}
            </ol>
          </details>}
        </div>
      )}
      <h4 className="text-cw-subheading">Encargos asociados</h4>
      {count === 0 && <p>{records?.size ? "Los encargos de este scope están en la papelera administrativa." : "Este scope no tiene encargos asociados."}</p>}
      {count > 0 && records && (
        <ul className={rowList}>
          {[...records].map(([id, periods]) => {
            const job = index.byJob.get(id);
            if (!visibleJob(job)) return null;
            const association = periods.some(period => period.ended_at === null) ? "Asociación vigente" : "Solo asociaciones históricas";
            const periodDetails = (
                <details>
                  <summary className={disclosure}>Periodos de asociación ({periods.length})</summary>
                  <div className="mt-1 grid gap-1">{periods.map((period, order) => {
                    const positions = index.positions.get(period.id);
                    return <p className={caption} key={period.id} data-membership-period={period.id}>
                      {period.ended_at === null ? "Periodo vigente" : "Periodo cerrado"}
                      {order > 0 && " · Reincorporación"} · {membershipDates(period)} · {positions?.length
                        ? `${positions.length === 1 ? "Posición documental" : "Posiciones documentales"} ${positions.map((position) => position + 1).join(", ")}`
                        : "Sin posición documental"}
                    </p>;
                  })}</div>
                </details>
            );
            return (
              <li key={id} data-history-job={id} data-match={matches.has(id)} className={historyRow}>
                {job ? renderJob(job, scope.id, association, periodDetails) : <>
                  <p className="flex flex-wrap gap-x-2"><span>Encargo #{id} · Sin estado disponible · {association}</span><RowMatch matched={matches.has(id)} /></p>
                  {periodDetails}
                </>}
              </li>
            );
          })}
        </ul>
      )}
      {relatedDays.size > 0 && <details>
        <summary className={disclosure}>Jornadas relacionadas ({relatedDays.size})</summary>
        <ul className={`mt-1 grid gap-1 ${caption}`}>
          {index.days.filter(day => relatedDays.has(day.id)).map(day => (
            <li key={day.id}>{formatDate(dayDate(day.id), longDate, day.id)}</li>
          ))}
        </ul>
      </details>}
      {renderAddition(scope)}
    </article>
  );
}

export function WorkHistory({ entry, jobs, scopes, periods, client, onReturn, onResume, onOpenJob, onOpenScope, renderAddition }: {
  entry: HistoryEntry | null;
  jobs: Job[];
  scopes: Scope[];
  periods: ScopeMembership[];
  client: number;
  onReturn: () => void;
  onResume: () => void;
  onOpenJob: OpenJob;
  onOpenScope: OpenScope;
  renderAddition: (scope: Scope) => ReactNode;
}) {
  const [mode, setMode] = useState<HistoryMode>("day");
  const [views, setViews] = useState({ day: initial, scope: initial });
  const [direct, setDirect] = useState<{ entry: HistoryEntry; criteria: Criteria } | null>(null);
  const groupList = useRef<HTMLUListElement>(null);
  const directScope = entry?.scope ?? null;
  const actualMode = directScope === null ? mode : "scope";
  const criteria = directScope === null
    ? views[mode]
    : direct && direct.entry === entry
      ? direct.criteria
      : { ...initial, page: 0, selected: String(directScope) };
  const active = entry !== null;
  const index = useMemo(() => active ? indexWorkHistory(jobs, scopes, periods) : null, [active, jobs, scopes, periods]);
  const { query, includeRemoved } = criteria;
  const results = useMemo(() => index ? searchWorkHistory(index, actualMode, query, includeRemoved) : [], [index, actualMode, query, includeRemoved]);
  if (!entry || !index) return null;

  const directIndex = criteria.page === 0 ? results.findIndex(({ group }) => group.id === criteria.selected) : -1;
  const { page, pages, items } = pagination(results, criteria.page || Math.floor(directIndex / pageSize) + 1);
  const selected = items.find(({ group }) => group.id === criteria.selected) ?? items[0];

  function update(patch: Partial<Criteria>) {
    const next = { ...criteria, page, ...patch };
    if (entry && directScope !== null) setDirect({ entry, criteria: next });
    else setViews((old) => ({ ...old, [mode]: next }));
  }

  function changePage(next: number) {
    if (groupList.current) groupList.current.scrollTop = 0;
    update({ page: next, selected: null });
  }

  function selectMode(next: HistoryMode) {
    if (next === actualMode) return;
    setMode(next);
    if (directScope !== null) onResume();
  }

  return (
    <section className="cw-ui workHistory grid min-w-0 gap-3 bg-transparent wrap-anywhere" id="work-history" aria-labelledby="history-heading">
      <header className="grid justify-items-start gap-2">
        <Button id="history-return" icon={ArrowLeft} variant="ghost" size="compact" className="-ms-4" onClick={onReturn}>Volver al listado de encargos</Button>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h2 id="history-heading" className="text-cw-page" tabIndex={-1}>Historial de trabajo</h2>
          {directScope !== null && <Button variant="ghost" size="compact" onClick={onResume}>Retomar consulta anterior</Button>}
        </div>
      </header>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <SegmentedControl label="Modalidad del historial" options={modes} value={actualMode} onChange={selectMode} />
        <div className="relative min-w-0 flex-[1_1_15rem]">
          <label htmlFor="history-search" className="sr-only">
            {actualMode === "day" ? "Buscar por nombre, fecha o ID" : "Buscar por nombre, fecha, ID o instrucciones"}
          </label>
          <Icon icon={Search} size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-cw-text-secondary" />
          <TextInput type="search" id="history-search" className="ps-9!" placeholder={actualMode === "day" ? "Buscar nombre, fecha o ID…" : "Buscar, también en instrucciones…"}
            value={query} onChange={(event) => {
              if (groupList.current) groupList.current.scrollTop = 0;
              update({ query: event.target.value, page: 1 });
            }} />
        </div>
        <Checkbox id="history-trash" checked={includeRemoved} onChange={(event) => update({ includeRemoved: event.target.checked, page: criteria.page })}>
          Incluir papelera administrativa
        </Checkbox>
      </div>
      {selected ? (
        <div className="grid min-w-0 items-start gap-3 min-[960px]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
          <nav className={`${panel} grid gap-2 p-2`} aria-label={actualMode === "day" ? "Jornadas del historial" : "Scopes del historial"}>
            <ul ref={groupList} key={actualMode} className="grid max-h-44 gap-1 overflow-y-auto p-1 min-[960px]:max-h-[min(28rem,56vh)]"
              aria-label={actualMode === "day" ? "Jornadas" : "Scopes"}>
              {items.map((result) => {
                const { group, matches, groupMatch } = result;
                return (
                  <li key={group.id}>
                    <button type="button" className="grid w-full min-w-0 cursor-pointer gap-0.5 rounded-cw-md border border-transparent px-2.5 py-2 text-start hover:bg-cw-surface-secondary aria-pressed:border-cw-brand-primary aria-pressed:bg-cw-surface-selected"
                      id={`history-group-${actualMode}-${group.id}`} aria-pressed={group === selected.group} aria-controls="history-detail" data-history-group={group.id}
                      onClick={() => update({ selected: group.id })}>
                      <strong className="text-cw-label">{group.kind === "day" ? formatDate(dayDate(group.id), shortDate, group.id) : `Scope #${group.id}`}</strong>
                      <span className={caption}>{group.kind === "scope" && `${scopeDate(group.scope)} · `}{jobCount(result.count)}</span>
                      {Boolean(matches.size || groupMatch) && <Match />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-1 border-t border-cw-border-divider px-1 pt-2">
              <p role="status" className={caption}>
                {results.length} {actualMode === "day" ? (results.length === 1 ? "jornada" : "jornadas") : (results.length === 1 ? "scope" : "scopes")} · Página {page} de {pages}
              </p>
              {pages > 1 && <div className="flex gap-1">
                <Button icon={ChevronLeft} iconOnly aria-label="Anterior" variant="outline" disabled={page === 1} onClick={() => changePage(page - 1)} />
                <Button icon={ChevronRight} iconOnly aria-label="Siguiente" variant="outline" disabled={page === pages} onClick={() => changePage(page + 1)} />
              </div>}
            </div>
          </nav>
          <HistoryDetail key={`${actualMode}-${selected.group.id}`} result={selected} index={index} includeRemoved={includeRemoved}
            client={client} onOpenJob={onOpenJob} onOpenScope={onOpenScope} renderAddition={renderAddition} />
        </div>
      ) : <p role="status" className={`${panel} p-4 ${caption}`}>
        {query.trim() ? "No hay grupos que coincidan con la búsqueda."
          : actualMode === "scope" ? "Aún no hay scopes registrados." : "No hay encargos visibles en el historial."}
      </p>}
    </section>
  );
}
