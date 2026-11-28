import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { dailyScope } from "./dailyScope";
import { manualItem, parseScope, type Draft } from "./scopeParser";

import { productionLabels } from "./JobState";

import { type Job } from "./JobState";
import { requestLabels, SourcePicker, type RequestKind } from "./JobRequest";
type Row = Draft & { key: string };
type Entry = {
  title: string;
  priority: number | null;
  kind: string;
  job: number;
  job_name: string;
  added_at: string | null;
};
export type Scope = {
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
  const count = new Set(scope.items.map((item) => item.job)).size;
  return `${count} ${count === 1 ? "encargo" : "encargos"}`;
}
export function Scopes({
  client,
  jobs,
  refreshJobs,
  history,
  openJob,
  drafts,
  loading,
  onBusy,
}: {
  client: number;
  jobs: Job[];
  history: Scope[];
  openJob: (job: number, scope: number, trigger: HTMLElement) => void;
  refreshJobs: () => Promise<void>;
  drafts: Map<number, ScopeDraft>;
  loading: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const productionByJob = new Map(
    jobs.map((j) => [j.id, productionLabels[j.production]]),
  );
  const saved = drafts.get(client);
  const [adding, setAdding] = useState<number | null>(null);
  const [additions, setAdditions] = useState(() => saved?.additions ?? {});
  const [original, setOriginal] = useState(() => saved?.original ?? "");
  const [replacePreview, setReplacePreview] = useState(false);
  const [rows, setRows] = useState<Row[]>(() => saved?.rows ?? []);
  const [token, setToken] = useState(() => saved?.token ?? crypto.randomUUID());
  const [now, setNow] = useState(() => new Date());
  const { today } = dailyScope(history, now);
  const [panel, setPanel] = useState<"compose" | "browse" | null>(null);
  const [scopeId, setScopeId] = useState<number | null>(null);
  const scope = history.find((entry) => entry.id === scopeId) ?? history[0];
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  const scopeInstructions = useRef<HTMLTextAreaElement>(null);
  const scopeSelect = useRef<HTMLSelectElement>(null);
  const focusPanel = useRef(false);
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
    if (panel === null && panelTrigger.current) {
      panelTrigger.current.focus();
      panelTrigger.current = null;
    } else if (focusPanel.current) {
      (panel === "compose" ? scopeInstructions.current : scopeSelect.current)?.focus();
    }
    focusPanel.current = false;
  }, [panel, scopeId]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; warning: boolean } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!notice || notice.warning) return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  function showPanel(next: "compose" | "browse", trigger: HTMLButtonElement, id?: number) {
    panelTrigger.current = trigger;
    if (panel === next && id === undefined) {
      setPanel(null);
      return;
    }
    if (panel === next && id === scopeId) {
      scopeSelect.current?.focus();
      return;
    }
    focusPanel.current = true;
    if (id !== undefined) setScopeId(id);
    setPanel(next);
  }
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
    setPanel((current) => current === "compose" ? null : current);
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
    const { linked, title, source, folder, token } = addition;
    if (saving.current || !linked) return;
    setSaving(true);
    setError("");
    setNotice(null);
    try {
      let warnings: string[] = [];
      if (Object.hasOwn(requestLabels, linked)) {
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
      await refreshJobs();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="contextualScopes">
      {today.length > 0 && (
        <section className="dailyScopeCard" aria-labelledby="daily-scope-heading">
          <h3 id="daily-scope-heading">Scopes del día <span>{today.length}</span></h3>
          <ul>
            {today.map((entry) => (
              <li key={entry.id} data-daily-scope={entry.id}>
                <div><strong>Scope #{entry.id}</strong> <span>{countJobs(entry)}</span></div>
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Ver scope #${entry.id}`}
                  aria-controls="scope-browser"
                  aria-expanded={panel === "browse" && scope?.id === entry.id}
                  onClick={(event) => showPanel("browse", event.currentTarget, entry.id)}
                >
                  Ver scope
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="scopeActions">
        <button
          type="button"
          className="secondary"
          aria-expanded={panel === "compose"}
          aria-controls="scope-composer"
          onClick={(event) => showPanel("compose", event.currentTarget)}
        >
          + Nuevo scope{hasDraft && " · Borrador"}
        </button>
        {history.length > 0 && (
          <button
            type="button"
            className="secondary"
            aria-expanded={panel === "browse"}
            aria-controls="scope-browser"
            onClick={(event) => showPanel("browse", event.currentTarget)}
          >
            Consultar scopes
          </button>
        )}
      </div>
      <section id="scope-composer" className="scopeComposer scopePanel" hidden={panel !== "compose"} aria-label="Nuevo scope">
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
        <button type="button" className="secondary" onClick={() => setPanel(null)}>Ocultar formulario</button>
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
      <section id="scope-browser" className="scopePanel" hidden={panel !== "browse"} aria-label="Consulta de scopes">
        <button type="button" className="secondary" onClick={() => setPanel(null)}>Cerrar consulta</button>
        <label>
          Scope registrado
          <select ref={scopeSelect} value={scope?.id ?? ""} onChange={(event) => setScopeId(Number(event.target.value))}>
            {history.map((entry) => (
              <option key={entry.id} value={entry.id}>
                Scope #{entry.id} · {new Date(entry.created).toLocaleString("es-MX")}
              </option>
            ))}
          </select>
        </label>
          {history.map((s) => {
            const addition = additions[s.id];
            const linked = addition?.linked ?? "";
            const creatingJob = Object.hasOwn(requestLabels, linked);
            return (
              <article key={s.id} data-scope-id={s.id} hidden={scope?.id !== s.id}>
                  <h3>Scope #{s.id} · {countJobs(s)}</h3>
                  {s.original && <pre>{s.original}</pre>}
                  <ol>
                    {s.items.map((it, i) => (
                      <li key={i}>
                        <strong>{it.title}</strong> ·{" "}
                        {it.priority ? "P" + it.priority : "Sin prioridad"} ·{" "}
                        <span
                          className="pill"
                          data-tone={it.kind === "revision" ? "delivered" : undefined}
                        >
                          {it.kind === "revision"
                            ? "Revisión histórica"
                            : it.kind === "linked"
                              ? "Vinculado"
                              : requestLabels[it.kind as keyof typeof requestLabels] ?? "Nuevo"}
                        </span>{" "}
                        <span className="pill">
                          {productionByJob.get(it.job) ?? "Sin estado disponible"}
                        </span>
                        {it.added_at
                          ? " · Incorporado " +
                            new Date(it.added_at).toLocaleString("es-MX")
                          : ""}{" "}
                        ·{" "}
                        <button className="jobtitle" onClick={(event) => openJob(it.job, s.id, event.currentTarget)}>
                          {it.job_name} (#{it.job})
                        </button>
                        {jobs.find((j) => j.id === it.job)?.availability ===
                          "available" && (
                          <button
                            className="secondary"
                            onClick={() =>
                              invoke("open_job", { client, job: it.job }).catch((e) =>
                                setError(String(e)),
                              )
                            }
                          >
                            Abrir carpeta
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      if (!addition) {
                        editAddition(s.id, { title: "", folder: true, linked: "", source: null, token: crypto.randomUUID() });
                      }
                      setAdding(adding === s.id ? null : s.id);
                    }}
                  >
                    {adding === s.id ? "Ocultar incorporación" : "Añadir encargo"}
                  </button>
                  {adding === s.id && addition && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void incorporate(s.id, addition);
                      }}
                    >
                      <fieldset disabled={busy}>
                        <label>
                          Encargo
                          <select
                            value={linked}
                            required
                            onChange={(e) => editAddition(s.id, { linked: e.target.value, source: null })}
                          >
                            <option value="">Seleccionar</option>
                            {Object.entries(requestLabels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
                            {jobs
                              .filter(
                                (j) =>
                                  j.lifecycle === "current" &&
                                  !s.items.some((it) => it.job === j.id),
                              )
                              .map((j) => (
                                <option key={j.id} value={j.id}>
                                  {j.name} · #{j.id}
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
                                onChange={(e) => editAddition(s.id, { title: e.target.value })}
                              />
                            </label>
                            <label>
                              <input
                                type="checkbox"
                                disabled={linked !== "new"}
                                checked={linked !== "new" || addition.folder}
                                onChange={(e) => editAddition(s.id, { folder: e.target.checked })}
                              />{" "}
                              Crear carpeta
                            </label>
                            {linked !== "new" && <SourcePicker key={linked} kind={linked as RequestKind} jobs={jobs} value={addition.source} onChange={(source) => editAddition(s.id, { source })} />}
                          </>
                        ) : null}
                        <button>Guardar incorporación</button>
                        <DiscardDraft onDiscard={() => clearAddition(s.id)} />
                      </fieldset>
                    </form>
                  )}
              </article>
            );
          })}
      </section>
    </div>
  );
}
