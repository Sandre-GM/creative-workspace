import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { dailyScope } from "./dailyScope";
import { manualItem, parseScope, type Draft } from "./scopeParser";

import type { Job } from "./JobState";
import { requestLabels, SourcePicker, type RequestKind } from "./JobRequest";
import { WorkHistory, type HistoryEntry } from "./WorkHistory";
import { editScopeMembership, type ScopeMembership } from "./scopeMemberships";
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

function DiscardDraft({ onDiscard }: { onDiscard: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="actions">
      {confirming && <span role="status">¿Descartar este borrador?</span>}
      <button type="button" className="secondary" onClick={() => setConfirming(!confirming)}>
        {confirming ? "Conservar borrador" : "Descartar borrador"}
      </button>
      {confirming && <button type="button" onClick={onDiscard}>Descartar cambios</button>}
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
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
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

  useLayoutEffect(() => {
    if (entry || !panelTrigger.current) return;
    if (composing) {
      scopeInstructions.current?.focus();
    } else {
      panelTrigger.current.focus();
      panelTrigger.current = null;
    }
  }, [composing]);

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
      {today.length > 0 && (
        <section className="dailyScopeCard" aria-labelledby="daily-scope-heading" hidden={entry !== null}>
          <h3 id="daily-scope-heading">Scopes del día <span>{today.length}</span></h3>
          <ul>
            {today.map((entry) => (
              <li key={entry.id} data-daily-scope={entry.id}>
                <div><strong>Scope #{entry.id}</strong> <span>{countJobs(entry)}</span></div>
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Ver scope #${entry.id}`}
                  onClick={(event) => openHistory(event.currentTarget, entry.id)}
                >
                  Ver scope
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="scopeActions" hidden={entry !== null}>
        <button
          type="button"
          className="secondary"
          aria-expanded={composing}
          aria-controls="scope-composer"
          onClick={(event) => {
            panelTrigger.current = event.currentTarget;
            setComposing(!composing);
          }}
        >
          + Nuevo scope{hasDraft && " · Borrador"}
        </button>
        {(history.length > 0 || jobs.length > 0) && (
          <button
            type="button"
            className="secondary"
            onClick={(event) => openHistory(event.currentTarget)}
          >
            Historial de trabajo
          </button>
        )}
      </div>
      <section id="scope-composer" className="scopeComposer scopePanel" hidden={entry !== null || !composing} aria-label="Nuevo scope">
        <fieldset disabled={busy || loading}>
          <label htmlFor="instructions">Instrucciones originales</label>
          <textarea
            ref={scopeInstructions}
            id="instructions"
            rows={5}
            maxLength={100000}
            value={original}
            placeholder={
              "Prioridad 1: Ilustración editorial\nP2: Ajuste de portada"
            }
            onChange={(e) => setOriginal(e.target.value)}
          />
          <div className="actions">
            <button
              className="secondary"
              disabled={!original.trim()}
              onClick={() => {
                if (rows.length) {
                  setReplacePreview(true);
                } else {
                  analyze();
                }
              }}
            >
              Analizar instrucciones
            </button>
            <button
              className="secondary"
              disabled={rows.length >= 200}
              onClick={() => setRows([...rows, row(manualItem())])}
            >
              Añadir elemento manual
            </button>
          </div>
          {replacePreview && (
            <div className="actions">
              <span>
                ¿Sustituir los elementos de la vista previa por el nuevo análisis?
              </span>
              <button onClick={analyze}>Sustituir vista previa</button>
              <button
                className="secondary"
                onClick={() => setReplacePreview(false)}
              >
                Conservar edición
              </button>
            </div>
          )}
          {rows.length > 0 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <h3>Vista previa editable</h3>
              {rows.map((r, i) => {
                return (
                  <article key={r.key}>
                    <div className="actions">
                      <strong>Elemento {i + 1}</strong>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() =>
                          setRows(rows.filter((v) => v.key !== r.key))
                        }
                      >
                        Quitar de la vista previa
                      </button>
                    </div>
                    <label>
                      Nombre
                      <input
                        required
                        value={r.title}
                        maxLength={r.folder ? 72 : 240}
                        onChange={(e) => edit(r.key, { title: e.target.value })}
                      />
                    </label>
                    <div className="actions">
                      <label>
                        Prioridad
                        <input
                          type="number"
                          min="1"
                          max="99"
                          placeholder="Sin prioridad"
                          value={r.priority ?? ""}
                          onChange={(e) =>
                            edit(r.key, {
                              priority: e.target.value
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                        />
                      </label>
                      <label>
                        Clasificación
                        <select
                          value={r.kind}
                          onChange={(e) => {
                            const kind = e.target.value as Draft["kind"];
                            edit(r.key, {
                              kind,
                              folder: kind !== "linked",
                              job: null,
                            });
                          }}
                        >
                          {Object.entries(requestLabels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
                          <option value="linked">Incorporar encargo existente</option>
                        </select>
                      </label>
                    </div>
                    {r.kind === "new" ? (
                      <label>
                        <input
                          type="checkbox"
                          checked={r.folder}
                          onChange={(e) =>
                            edit(r.key, { folder: e.target.checked })
                          }
                        />{" "}
                        Crear carpeta para el encargo
                      </label>
                    ) : (
                      <SourcePicker key={r.kind} jobs={jobs} kind={r.kind} value={r.job} onChange={job => edit(r.key,{job})} />
                    )}
                  </article>
                );
              })}
              <button disabled={busy}>
                {busy ? "Guardando…" : "Guardar scope"}
              </button>
            </form>
          )}
          {hasDraft && <DiscardDraft onDiscard={() => {
            clearComposer();
            setError("");
          }} />}
        </fieldset>
        <button type="button" className="secondary" onClick={() => setComposing(false)}>Ocultar formulario</button>
      </section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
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
