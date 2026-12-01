import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { History, Layers, Plus } from "lucide-react";
import { dailyScope } from "./dailyScope";
import { manualItem, parseScope, type Draft } from "./scopeParser";

import type { Job } from "./JobState";
import { requestLabels, SourcePicker, type RequestKind } from "./JobRequest";
import { WorkHistory, type HistoryEntry } from "./WorkHistory";
import { editScopeMembership, type ScopeMembership } from "./scopeMemberships";
import { JobSourcePicker } from "./JobSourcePicker";
import { Button } from "./ui/Button";
import { Checkbox, FormField, Select, TextArea, TextInput } from "./ui/FormField";
import { InlineAlert, LoadingIndicator } from "./ui/Feedback";
import { Icon } from "./ui/Icon";
import { Modal } from "./ui/Modal";
type Row = Draft & { key: string };
type Entry = {
  position: number;
  membership_id: number;
  title: string;
  priority: number | null;
  kind: string;
  job: number;
  job_name: string;
  added_at: string | null;
};
export type Scope = {
  active_job_count: number;
  id: number;
  created: string;
  original: string;
  items: Entry[];
};
type AdditionDraft = {
  linked: string;
  source: number | null;
  title: string;
  folder: boolean;
  token: string;
  membershipToken?: string;
};
export type ScopeDraft = {
  original: string;
  rows: Row[];
  token: string;
  additions: Record<number, AdditionDraft>;
};

function DiscardDraft({ onDiscard, styled = false }: { onDiscard: () => void; styled?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className={styled ? "flex flex-wrap items-center gap-2" : "actions"}>
      {confirming && <span role="status">¿Descartar este borrador?</span>}
      {styled ? (
        <>
          <Button variant="ghost" size="compact" onClick={() => setConfirming(!confirming)}>
            {confirming ? "Conservar borrador" : "Descartar borrador"}
          </Button>
          {confirming && <Button variant="danger" size="compact" onClick={onDiscard}>Descartar cambios</Button>}
        </>
      ) : (
        <>
          <button type="button" className="secondary" onClick={() => setConfirming(!confirming)}>
            {confirming ? "Conservar borrador" : "Descartar borrador"}
          </button>
          {confirming && <button type="button" onClick={onDiscard}>Descartar cambios</button>}
        </>
      )}
    </div>
  );
}
const row = (draft: Draft): Row => ({
  ...draft,
  key: crypto.randomUUID(),
});
function countJobs(scope: Scope) {
  const count = scope.active_job_count;
  return `${count} ${count === 1 ? "encargo" : "encargos"}`;
}
export function Scopes({
  client,
  jobs,
  refreshJobs,
  history,
  periods,
  openJob,
  drafts,
  loading,
  onBusy,
  entry,
  openHistory,
  returnToJobs,
  resumeHistory,
}: {
  client: number;
  jobs: Job[];
  history: Scope[];
  periods: ScopeMembership[];
  openJob: (job: number, scope: number | null, trigger: HTMLElement) => void;
  refreshJobs: () => Promise<void>;
  drafts: Map<number, ScopeDraft>;
  loading: boolean;
  onBusy: (busy: boolean) => void;
  entry: HistoryEntry | null;
  openHistory: (trigger: HTMLElement, scope?: number) => void;
  returnToJobs: () => void;
  resumeHistory: () => void;
}) {
  const saved = drafts.get(client);
  const [adding, setAdding] = useState<number | null>(null);
  const [additions, setAdditions] = useState(() => saved?.additions ?? {});
  const [original, setOriginal] = useState(() => saved?.original ?? "");
  const [replacePreview, setReplacePreview] = useState(false);
  const [rows, setRows] = useState<Row[]>(() => saved?.rows ?? []);
  const [token, setToken] = useState(() => saved?.token ?? crypto.randomUUID());
  const [now, setNow] = useState(() => new Date());
  const { today } = dailyScope(history, now);
  const [composing, setComposing] = useState(false);
  const panelTrigger = useRef<HTMLButtonElement>(null);
  const formId = useId();
  const scopeInstructions = useRef<HTMLTextAreaElement>(null);
  const saving = useRef(false);
  const hasDraft = original.length > 0 || rows.length > 0;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useLayoutEffect(() => {
    if (hasDraft || Object.keys(additions).length) {
      drafts.set(client, { original, rows, token, additions });
    } else {
      drafts.delete(client);
    }
  }, [drafts, client, hasDraft, original, rows, token, additions]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; warning: boolean } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!notice || notice.warning) return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  function edit(key: string, patch: Partial<Row>) {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function analyze() {
    const parsed = parseScope(original);
    setReplacePreview(false);
    if (parsed.length === 0 || parsed.length > 200) {
      setError("El análisis debe producir entre 1 y 200 elementos.");
      return;
    }
    setError("");
    setRows(parsed.map(row));
  }
  function clearComposer() {
    setRows([]);
    setOriginal("");
    setReplacePreview(false);
    setToken(crypto.randomUUID());
    setComposing(false);
  }
  function editAddition(scope: number, patch: Partial<AdditionDraft>) {
    setAdditions((all) => ({ ...all, [scope]: { ...all[scope], ...patch } }));
  }
  function clearAddition(scope: number) {
    setAdding(null);
    setAdditions((all) => {
      const next = { ...all };
      delete next[scope];
      return next;
    });
  }
  function setSaving(value: boolean) {
    saving.current = value;
    setBusy(value);
    onBusy(value);
  }
  async function save() {
    if (saving.current || loading || !rows.length) return;
    setSaving(true);
    setNotice(null);
    setError("");
    try {
      const result = await invoke<{ id: number; warnings: string[] }>(
        "save_scope",
        {
          client,
          token,
          original,
          items: rows.map(({ title, priority, kind, job, folder }) => ({
            title,
            priority,
            kind,
            job,
            folder,
          })),
        },
      );
      clearComposer();
      setNotice({
        text: ["Scope #" + result.id + " guardado.", ...result.warnings].join(" "),
        warning: result.warnings.length > 0,
      });
      await refreshJobs();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }
  async function incorporate(scope: number, addition: AdditionDraft) {
    const { linked, title, source, folder, token, membershipToken } = addition;
    if (saving.current || !linked) return;
    const creatingJob = Object.hasOwn(requestLabels, linked);
    const job = jobs.find(({ id }) => id === Number(linked));
    if (!creatingJob) {
      if (job?.lifecycle !== "current") return;
      if (!membershipToken && job.scopes.split(",").includes(String(scope))) return;
    }
    setSaving(true);
    setError("");
    setNotice(null);
    let rejection: string | null = null;
    try {
      let warnings: string[] = [];
      if (creatingJob) {
        const result = await invoke<{ warnings: string[] }>("new_scope_job", {
          client,
          scope,
          input: {
            name: title,
            folder: linked === "new" ? folder : true,
            relation: linked === "new" ? null : { kind: linked, source },
            token,
          },
        });
        warnings = result.warnings;
      } else if (membershipToken || periods.some((period) => period.scope === scope && period.job === Number(linked))) {
        const request = membershipToken ?? crypto.randomUUID();
        editAddition(scope, { membershipToken: request });
        await editScopeMembership(client, Number(linked), request, { operation: "associate", destination: scope });
      } else {
        await invoke("append_scope", {
          client,
          scope,
          job: Number(linked),
          revision: false,
          changes: null,
        });
      }
      clearAddition(scope);
      setNotice({ text: ["Encargo incorporado al scope.", ...warnings].join(" "), warning: warnings.length > 0 });
    } catch (e) {
      rejection = String(e);
      setError(rejection);
    }
    try {
      if (rejection === null || !creatingJob) await refreshJobs();
    } catch (reason) {
      setError([rejection, `No se pudo actualizar el scope. ${String(reason)}`].filter(Boolean).join(" · "));
    } finally {
      setSaving(false);
    }
  }
  function renderAddition(scope: Scope) {
    const addition = additions[scope.id];
    const linked = addition?.linked ?? "";
    const creatingJob = Object.hasOwn(requestLabels, linked);
    const candidates = adding === scope.id ? jobs.filter((job) => job.lifecycle === "current" && !job.scopes.split(",").includes(String(scope.id))) : [];
    const priorJobs = adding === scope.id ? new Set(periods.filter((period) => period.scope === scope.id && period.ended_at !== null).map(({ job }) => job)) : null;
    const obsolete = linked !== "" && !creatingJob && !candidates.some(({ id }) => id === Number(linked));
    const retry = obsolete && addition?.membershipToken && jobs.some((job) => job.id === Number(linked) && job.lifecycle === "current");
    return (
      <>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            if (!addition) {
              editAddition(scope.id, { title: "", folder: true, linked: "", source: null, token: crypto.randomUUID() });
            }
            setAdding(adding === scope.id ? null : scope.id);
          }}
        >
          {adding === scope.id ? "Ocultar incorporación" : "Añadir encargo"}
        </button>
        {adding === scope.id && addition && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void incorporate(scope.id, addition);
            }}
          >
            <fieldset disabled={busy}>
              <label>
                Encargo
                <select
                  value={linked}
                  required
                  onChange={(e) => editAddition(scope.id, { linked: e.target.value, source: null, membershipToken: undefined })}
                >
                  <option value="">Seleccionar</option>
                  {Object.entries(requestLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
                  {obsolete && <option value={linked} disabled>{jobs.find(({ id }) => id === Number(linked))?.name ?? `Encargo #${linked}`} · Selección obsoleta</option>}
                  {candidates.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.name} · #{j.id}{priorJobs?.has(j.id) ? " · Reincorporación" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {creatingJob ? (
                <>
                  <label>
                    Nombre del encargo nuevo
                    <input
                      required
                      value={addition.title}
                      maxLength={linked !== "new" || addition.folder ? 72 : 240}
                      onChange={(e) => editAddition(scope.id, { title: e.target.value })}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      disabled={linked !== "new"}
                      checked={linked !== "new" || addition.folder}
                      onChange={(e) => editAddition(scope.id, { folder: e.target.checked })}
                    />{" "}
                    Crear carpeta
                  </label>
                  {linked !== "new" && <SourcePicker key={linked} kind={linked as RequestKind} jobs={jobs} value={addition.source} onChange={(source) => editAddition(scope.id, { source })} />}
                </>
              ) : null}
              {obsolete && <p role="status">La selección cambió. {retry ? "Puedes reintentar el envío anterior o elegir otro encargo." : "Elige otro encargo para continuar."}</p>}
              {retry ? <button type="button" onClick={() => void incorporate(scope.id, addition)}>Reintentar incorporación</button>
                : <button disabled={obsolete}>Guardar incorporación</button>}
              <DiscardDraft onDiscard={() => clearAddition(scope.id)} />
            </fieldset>
          </form>
        )}
      </>
    );
  }
  return (
    <div className="contextualScopes">
      <div className="cw-ui grid gap-2 bg-transparent" hidden={entry !== null}>
        {today.length > 0 && (
          <section className="dailyScopeCard grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-cw-lg border border-cw-border-subtle bg-cw-surface-primary px-4 py-1.5" aria-labelledby="daily-scope-heading">
            <Icon icon={Layers} className="text-cw-text-secondary" />
            <div>
              <h3 id="daily-scope-heading" className="flex items-center gap-2 text-cw-button">
                Scopes del día <span className="text-cw-caption text-cw-text-secondary">{today.length}</span>
              </h3>
              <ul>
                {today.map(scope => (
                  <li key={scope.id} data-daily-scope={scope.id} className="flex flex-wrap items-center justify-between gap-x-3">
                    <div className="text-cw-caption text-cw-text-secondary">Scope #{scope.id} · {countJobs(scope)}</div>
                    <Button variant="ghost" size="compact" className="text-cw-brand-text" aria-label={`Ver scope #${scope.id}`}
                      onClick={event => openHistory(event.currentTarget, scope.id)}>Ver scope →</Button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
        <div className="scopeActions flex flex-wrap justify-between gap-2">
          <Button ref={panelTrigger} icon={Plus} variant="outline" size="compact" aria-haspopup="dialog" aria-controls="scope-composer"
            onClick={() => { setError(""); setComposing(true); }}>
            Nuevo scope{hasDraft && " · Borrador"}
          </Button>
          {(history.length > 0 || jobs.length > 0) && (
            <Button icon={History} variant="ghost" size="compact"
              onClick={event => openHistory(event.currentTarget)}>Historial de trabajo</Button>
          )}
        </div>
        <Modal open={composing && !entry} id="scope-composer" className="scopeComposer" title="Nuevo scope" size="wide"
          initialFocus={scopeInstructions} returnFocus={panelTrigger} canClose={!busy}
          onRequestClose={() => { if (!saving.current) setComposing(false); }}
          footer={
            <>
              {busy && <LoadingIndicator label="Guardando…" />}
              <Button variant="outline" disabled={busy} onClick={() => setComposing(false)}>Cerrar</Button>
              <Button type="submit" form={formId} variant="primary" loading={busy}
                disabled={loading || !rows.length}>Guardar scope</Button>
            </>
          }>
          {composing && (
            <form id={formId} onSubmit={event => { event.preventDefault(); void save(); }}>
              {error && <div className="mb-3"><InlineAlert title={error} tone="danger" urgent /></div>}
              <fieldset disabled={busy || loading} className="grid items-start gap-4 min-[850px]:grid-cols-2">
                <div className="grid min-w-0 gap-3">
                  <FormField label="Instrucciones originales" id="instructions">
                    {field => <TextArea {...field} ref={scopeInstructions} rows={8} maxLength={100000}
                      value={original} onChange={event => setOriginal(event.target.value)} />}
                  </FormField>
                  <div className="flex flex-wrap gap-2">
                    <Button size="compact" variant="outline" disabled={!original.trim()}
                      onClick={() => rows.length ? setReplacePreview(true) : analyze()}>Analizar instrucciones</Button>
                    <Button size="compact" variant="ghost" disabled={rows.length >= 200}
                      onClick={() => setRows([...rows, row(manualItem())])}>Añadir encargo</Button>
                  </div>
                  {replacePreview && (
                    <div className="grid gap-2">
                      <p>¿Sustituir los elementos de la vista previa por el nuevo análisis?</p>
                      <div className="flex flex-wrap gap-2">
                        <Button size="compact" variant="primary" onClick={analyze}>Sustituir vista previa</Button>
                        <Button size="compact" variant="outline" onClick={() => setReplacePreview(false)}>Conservar edición</Button>
                      </div>
                    </div>
                  )}
                  {hasDraft && <DiscardDraft styled onDiscard={() => { clearComposer(); setError(""); }} />}
                </div>
                <div className="grid min-w-0 gap-3">
                  <h3 className="text-cw-heading">Encargos detectados{rows.length > 0 && ` · ${rows.length}`}</h3>
                  {!rows.length && <p className="text-cw-text-secondary">Analiza las instrucciones o añade un encargo manualmente.</p>}
                  {rows.map((item, index) => (
                    <article key={item.key} className="scopeDraftRow grid min-w-0 gap-2 rounded-cw-md border border-cw-border-subtle bg-cw-surface-primary p-3">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <strong>Encargo {index + 1}</strong>
                        <Button variant="ghost" size="compact"
                          onClick={() => setRows(rows.filter(row => row.key !== item.key))}>Quitar del borrador</Button>
                      </div>
                      <FormField label="Nombre" required>
                        {field => <TextInput {...field} value={item.title} maxLength={item.folder ? 72 : 240}
                          onChange={event => edit(item.key, { title: event.target.value })} />}
                      </FormField>
                      <div className="grid gap-2 min-[850px]:grid-cols-[minmax(80px,1fr)_minmax(0,2fr)]">
                        <FormField label="Prioridad">
                          {field => <TextInput {...field} type="number" min={1} max={99} value={item.priority ?? ""}
                            onChange={event => edit(item.key, { priority: event.target.value ? Number(event.target.value) : null })} />}
                        </FormField>
                        <FormField label="Tipo de solicitud">
                          {field => <Select {...field} value={item.kind} onChange={event => {
                            const kind = event.target.value as Draft["kind"];
                            edit(item.key, { kind, folder: kind !== "linked", job: null });
                          }}>
                            {Object.entries(requestLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
                            <option value="linked">Incorporar encargo existente</option>
                          </Select>}
                        </FormField>
                      </div>
                      {item.kind === "new" ? (
                        <Checkbox checked={item.folder} onChange={event => edit(item.key, { folder: event.target.checked })}>
                          Crear carpeta para el encargo
                        </Checkbox>
                      ) : (
                        <JobSourcePicker key={item.kind} jobs={jobs} kind={item.kind} value={item.job}
                          onChange={job => edit(item.key, { job })} />
                      )}
                    </article>
                  ))}
                </div>
              </fieldset>
            </form>
          )}
        </Modal>
      </div>
      {error && !composing && <p className="error" role="alert">{error}</p>}
      <div className={notice ? "scopeNotice" : "sr-only"}>
        <span role="status">{notice?.text}</span>
        {notice?.warning && (
          <button type="button" className="secondary" onClick={() => setNotice(null)}>Cerrar aviso</button>
        )}
      </div>
      <WorkHistory entry={entry} jobs={jobs} scopes={history} periods={periods} client={client} onReturn={returnToJobs}
        onResume={resumeHistory} onOpenJob={openJob} onOpenScope={(id, trigger) => openHistory(trigger, id)} renderAddition={renderAddition} />
    </div>
  );
}
