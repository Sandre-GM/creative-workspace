import { useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { DeliveryLink, openDelivery, openJobFolder, type DeliveryReference } from "./JobAccess";
import { folderLabel, deliveryLabels, productionLabels, type Job } from "./JobState";
import { requestLabels } from "./JobRequest";
import { isClosed, pageSize, pagination } from "./jobFilters";
import type { Scope } from "./Scopes";
import { indexWorkHistory, searchWorkHistory, type HistoryIndex, type HistoryMode, type HistoryResult } from "./historyGroups";
import { membershipDates, type ScopeMembership } from "./scopeMemberships";

export type HistoryEntry = { scope: number | null };
type OpenJob = (id: number, scope: number | null, trigger: HTMLElement) => void;
type OpenScope = (id: number, trigger: HTMLElement) => void;
type Criteria = { query: string; includeRemoved: boolean; page: number; selected: string | null };
const initial: Criteria = { query: "", includeRemoved: false, page: 1, selected: null };
const scopeDate = (scope: Scope) => new Date(scope.created).toLocaleString("es-MX");
const jobCount = (count: number) => `${count} ${count === 1 ? "encargo" : "encargos"}`;
const historyCount = ({ group, count, activeCount }: HistoryResult) => group.kind === "day" || count === 0
  ? jobCount(count)
  : `${jobCount(count)} · ${activeCount} ${activeCount === 1 ? "vigente" : "vigentes"}${count > activeCount ? ` · ${count - activeCount} solo con periodos anteriores` : ""}`;

function HistoryLinks({ client, job }: { client: number; job: Job }) {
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
      <button type="button" className="secondary" aria-expanded={expanded} disabled={loading} onClick={() => void toggle()}>
        {expanded ? "Ocultar enlaces" : "Ver enlaces de entrega"}
      </button>
      {expanded && (
        <div className="historyLinks">
          {loading && <p role="status">Cargando enlaces…</p>}
          {error && <p role="alert">{error}</p>}
          {links?.length === 0 && !loading && <p>Sin enlaces registrados.</p>}
          {!loading && links?.map((link) => (
            <div key={link.id}>
              <p>Entrega #{link.id} · {link.revision === job.current_revision ? "Ciclo vigente" : "Entrega histórica"}
                {link.revision !== null && ` · Revisión #${link.revision}`}</p>
              <DeliveryLink url={link.url} open={() => {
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

function HistoryJob({ job, client, scope, formerScopes, source, onOpenJob, onOpenScope }: {
  job: Job;
  client: number;
  scope: number | null;
  formerScopes?: ReadonlySet<number>;
  source?: Job;
  onOpenJob: OpenJob;
  onOpenScope: OpenScope;
}) {
  const [error, setError] = useState("");
  const activeScopes = job.scopes ? job.scopes.split(",").map(Number) : [];
  return (
    <>
      <button className="jobtitle" onClick={(event) => onOpenJob(job.id, scope, event.currentTarget)}>
        {job.name} (#{job.id})
      </button>
      <div className="badges historyBadges">
        <span data-tone={job.production}>Producción · {productionLabels[job.production]}</span>
        <span data-tone={job.delivery}>{job.current_revision ? `Revisión #${job.current_revision}` : "Original"} · {deliveryLabels[job.delivery]}</span>
        {job.historical_delivery && <span>Entrega anterior · {deliveryLabels[job.historical_delivery]}</span>}
        <span data-tone={job.availability}>{folderLabel(job)}</span>
        {job.lifecycle === "archived" && <span className="historyArchived">Archivado</span>}
        {job.lifecycle === "removed" && <span className="historyRemoved">Papelera administrativa</span>}
        {job.lifecycle === "current" && isClosed(job) && <span>Cerrado</span>}
      </div>
      {scope === null && <>
        {activeScopes.length ? <div className="actions historyAssociations">
          <span>Scopes vigentes</span>
          {activeScopes.map((id) => <button key={id} id={`history-job-${job.id}-scope-${id}`} className="secondary"
            onClick={(event) => onOpenScope(id, event.currentTarget)}>Scope #{id}</button>)}
        </div> : <p className="path">{formerScopes?.size ? "Sin scopes vigentes" : "Encargo independiente"}</p>}
        {!!formerScopes?.size && <div className="actions historyAssociations">
          <span>Scopes anteriores</span>
          {[...formerScopes].sort((a, b) => a - b).map((id) => <button key={id} id={`history-job-${job.id}-former-scope-${id}`} className="secondary"
            onClick={(event) => onOpenScope(id, event.currentTarget)}>Scope #{id}</button>)}
        </div>}
      </>}
      {job.source_id !== null && job.source_id !== undefined && (
        <p className="historyRelation">
          {job.relation_kind === "adjustment" ? "Ajuste de" : "Basado en"}{" "}
          {source ? <button className="jobtitle" onClick={(event) => onOpenJob(source.id, scope, event.currentTarget)}>{source.name} (#{source.id})</button> : `encargo #${job.source_id}`}
        </p>
      )}
      <div className="actions historyAccess">
        {job.folder && job.availability === "available" && <button className="secondary" onClick={() => {
          setError("");
          void openJobFolder(client, job.id).catch((e) => setError(String(e)));
        }}>Abrir carpeta</button>}
        {job.link_id !== null && <HistoryLinks client={client} job={job} />}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </>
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
  const renderJob = (job: Job, scope: number | null) => {
    const source = index.byJob.get(job.source_id ?? -1);
    return <HistoryJob job={job} client={client} scope={scope} source={visibleJob(source) ? source : undefined}
      formerScopes={index.formerScopes.get(job.id)} onOpenJob={onOpenJob} onOpenScope={onOpenScope} />;
  };

  if (group.kind === "day") return (
    <article id="history-detail" data-history-day={group.id}>
      <h3>Jornada {group.id} · {jobCount(count)}</h3>
      <ul className="historyRecords">
        {group.jobs.filter(visibleJob).map((job) => (
          <li key={job.id} data-history-job={job.id}>
            {matches.has(job.id) && <mark>Coincidencia</mark>}
            {renderJob(job, null)}
          </li>
        ))}
      </ul>
    </article>
  );

  const { scope } = group;
  const records = index.scopeJobs.get(scope.id);
  const items = scope.items.filter((item) => visibleJob(index.byJob.get(item.job)));
  return (
    <article id="history-detail" data-scope-id={scope.id}>
      <h3>Scope #{scope.id} · {historyCount(result)}</h3>
      <p className="path">{scopeDate(scope)} {groupMatch && !originalMatch && <mark>Coincidencia</mark>}</p>
      {scope.original && <>
        <h4>Instrucciones originales {originalMatch && <mark>Coincidencia</mark>}</h4>
        <pre>{scope.original}</pre>
      </>}
      {items.length > 0 && <>
        <h4>Elementos documentales</h4>
        <ol className="historyDocuments">
          {items.map((item) => <li key={item.position} value={item.position + 1}>
            <strong>{item.title}</strong> {itemMatches.has(item.position) && <mark>Coincidencia</mark>}
            <p className="path">
              {item.job_name} (#{item.job}) · {item.priority ? `P${item.priority}` : "Sin prioridad"} · {item.kind === "revision" ? "Revisión histórica" : item.kind === "linked" ? "Vinculado" : requestLabels[item.kind as keyof typeof requestLabels] ?? "Nuevo"}
              {item.added_at && ` · Incorporado ${new Date(item.added_at).toLocaleString("es-MX")}`}
            </p>
          </li>)}
        </ol>
      </>}
      {count === 0 && <p>{records?.size ? "Los encargos de este scope están en la papelera administrativa." : "Este scope no tiene encargos asociados."}</p>}
      {count > 0 && records && (
        <ul className="historyRecords">
          {[...records].map(([id, periods]) => {
            const job = index.byJob.get(id);
            if (!visibleJob(job)) return null;
            return (
              <li key={id} data-history-job={id}>
                {matches.has(id) && <mark>Coincidencia</mark>}
                {job ? renderJob(job, scope.id) : <p>Encargo #{id} · Sin estado disponible</p>}
                <div className="historyPeriods">{periods.map((period, order) => {
                  const positions = index.positions.get(period.id);
                  return <p className="path" key={period.id} data-membership-period={period.id}>
                    {period.ended_at === null ? "Periodo vigente" : "Periodo cerrado"}
                    {order > 0 && " · Reincorporación"} · {membershipDates(period)} · {positions?.length
                      ? `${positions.length === 1 ? "Posición documental" : "Posiciones documentales"} ${positions.map((position) => position + 1).join(", ")}`
                      : "Sin posición documental"}
                  </p>;
                })}</div>
              </li>
            );
          })}
        </ul>
      )}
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

  function selectMode(next: HistoryMode) {
    if (next === actualMode) return;
    setMode(next);
    if (directScope !== null) onResume();
  }

  return (
    <section className="workHistory" id="work-history" aria-labelledby="history-heading">
      <button type="button" id="history-return" className="secondary" onClick={onReturn}>← Volver al listado de encargos</button>
      <h2 id="history-heading" tabIndex={-1}>Historial de trabajo</h2>
      {directScope !== null && <button type="button" className="secondary" onClick={onResume}>Retomar consulta anterior</button>}
      <div className="actions" role="group" aria-label="Modalidad del historial">
        <button className={actualMode === "day" ? "" : "secondary"} aria-pressed={actualMode === "day"} onClick={() => selectMode("day")}>Por jornada</button>
        <button className={actualMode === "scope" ? "" : "secondary"} aria-pressed={actualMode === "scope"} onClick={() => selectMode("scope")}>Por scope</button>
      </div>
      <div className="historyControls">
        <label>
          {actualMode === "day" ? "Buscar por nombre, fecha o ID" : "Buscar por nombre, fecha, ID o instrucciones"}
          <input type="search" id="history-search" value={query} onChange={(event) => update({ query: event.target.value, page: 1 })} />
        </label>
        <label className="historyTrash">
          <input type="checkbox" id="history-trash" checked={includeRemoved} onChange={(event) => update({ includeRemoved: event.target.checked, page: criteria.page })} />{" "}
          Incluir papelera administrativa
        </label>
      </div>
      <p className="path" role="status">
        {results.length ? `${results.length} ${actualMode === "day" ? (results.length === 1 ? "jornada" : "jornadas") : (results.length === 1 ? "scope" : "scopes")} · Página ${page} de ${pages}`
          : query.trim() ? "No hay grupos que coincidan con la búsqueda."
          : actualMode === "scope" ? "Aún no hay scopes registrados." : "No hay encargos visibles en el historial."}
      </p>
      {selected && (
        <div className="historyLayout">
          <div className="historyMaster">
            <ul className="historyGroups" aria-label={actualMode === "day" ? "Jornadas" : "Scopes"}>
              {items.map((result) => {
                const { group, matches, groupMatch } = result;
                return (
                  <li key={group.id}>
                    <button type="button" className={group === selected.group ? "" : "secondary"}
                      id={`history-group-${actualMode}-${group.id}`} aria-pressed={group === selected.group} aria-controls="history-detail" data-history-group={group.id}
                      onClick={() => update({ selected: group.id })}>
                      <strong>{group.kind === "day" ? group.id : `Scope #${group.id}`}</strong>
                      <span>{group.kind === "scope" && `${scopeDate(group.scope)} · `}{historyCount(result)}</span>
                      {Boolean(matches.size || groupMatch) && <mark>Coincidencia</mark>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {pages > 1 && <div className="actions">
              <button disabled={page === 1} onClick={() => update({ page: page - 1, selected: null })}>Anterior</button>
              <button disabled={page === pages} onClick={() => update({ page: page + 1, selected: null })}>Siguiente</button>
            </div>}
          </div>
          <HistoryDetail key={`${actualMode}-${selected.group.id}`} result={selected} index={index} includeRemoved={includeRemoved}
            client={client} onOpenJob={onOpenJob} onOpenScope={onOpenScope} renderAddition={renderAddition} />
        </div>
      )}
    </section>
  );
}
