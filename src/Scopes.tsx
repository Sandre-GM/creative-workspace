import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { manualItem, parseScope, type Draft } from "./scopeParser";

import { productionLabels } from "./JobState";

type Job = {
  production: keyof typeof productionLabels;
  id: number;
  name: string;
  day: string;
  status: string;
  lifecycle: string;
  availability: string;
};
type Row = Draft & { key: string; search: string };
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
const row = (draft: Draft): Row => ({
  ...draft,
  key: crypto.randomUUID(),
  search: "",
});
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function Scopes({
  client,
  jobs,
  refreshJobs,
  history,
  openJob,
}: {
  client: number;
  jobs: Job[];
  history: Scope[];
  openJob: (job: number) => void;
  refreshJobs: () => Promise<void>;
}) {
  const productionByJob = new Map(
    jobs.map((j) => [j.id, productionLabels[j.production]]),
  );
  const [newTitle, setNewTitle] = useState(""),
    [newFolder, setNewFolder] = useState(true),
    [addToken, setAddToken] = useState(() => crypto.randomUUID());
  const [adding, setAdding] = useState<number | null>(null),
    [linked, setLinked] = useState(""),
    [withRevision, setWithRevision] = useState(false);
  const [brief, setBrief] = useState(""),
    [rank, setRank] = useState("");
  const [original, setOriginal] = useState("");
  const [replacePreview, setReplacePreview] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);

  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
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
  async function save() {
    setBusy(true);
    setMessage("");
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
      setRows([]);
      setOriginal("");
      setReplacePreview(false);
      setToken(crypto.randomUUID());
      setMessage(
        ["Scope #" + result.id + " guardado.", ...result.warnings].join(" "),
      );
      await refreshJobs();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <h2>Nuevo scope</h2>
      <fieldset disabled={busy}>
        <label htmlFor="instructions">Instrucciones originales</label>
        <textarea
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
              const options = jobs.filter(
                (j) =>
                  j.lifecycle === "current" &&
                  (j.id === r.job ||
                    fold(j.name + " " + j.day + " #" + j.id).includes(
                      fold(r.search),
                    )),
              );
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
                      maxLength={r.kind === "new" && r.folder ? 72 : 240}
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
                            folder: kind === "new",
                            job: null,
                          });
                        }}
                      >
                        <option value="new">Encargo nuevo</option>
                        <option value="linked">Vincular sin revisión</option>
                        <option value="revision">Revisión</option>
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
                    <>
                      <label>
                        Buscar encargo de este cliente
                        <input
                          value={r.search}
                          onChange={(e) =>
                            edit(r.key, { search: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Encargo vinculado
                        <select
                          required
                          value={r.job ?? ""}
                          onChange={(e) =>
                            edit(r.key, { job: Number(e.target.value) || null })
                          }
                        >
                          <option value="">Seleccionar encargo…</option>
                          {options.map((j) => (
                            <option key={j.id} value={j.id}>
                              {j.name} · {j.day} · #{j.id}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                </article>
              );
            })}
            <button disabled={busy}>
              {busy ? "Guardando…" : "Guardar scope"}
            </button>
          </form>
        )}
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <h2>
        Scopes históricos <span>{history.length}</span>
      </h2>
      {history.length === 0 && <p>Aún no hay scopes guardados.</p>}
      {history.map((s) => (
        <article key={s.id}>
          <details>
            <summary>
              Scope #{s.id} · {new Date(s.created).toLocaleString("es-MX")} ·{" "}
              {s.items.length} elementos
            </summary>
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
                      ? "Revisión"
                      : it.kind === "linked"
                        ? "Vinculado"
                        : "Nuevo"}
                  </span>{" "}
                  <span className="pill">
                    {productionByJob.get(it.job) ?? "Sin estado disponible"}
                  </span>
                  {it.added_at
                    ? " · Incorporado " +
                      new Date(it.added_at).toLocaleString("es-MX")
                    : ""}{" "}
                  ·{" "}
                  <button className="jobtitle" onClick={() => openJob(it.job)}>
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
              onClick={() => {
                setAdding(adding === s.id ? null : s.id);
                setLinked("");
                setWithRevision(false);
                setBrief("");
                setRank("");
                setNewTitle("");
                setAddToken(crypto.randomUUID());
              }}
            >
              Añadir encargo
            </button>
            {adding === s.id && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setError("");
                  try {
                    let warnings: string[] = [];
                    if (linked === "new") {
                      const result = await invoke<{ warnings: string[] }>(
                        "new_scope_job",
                        {
                          client,
                          scope: s.id,
                          input: {
                            name: newTitle,
                            folder: newFolder,
                            token: addToken,
                          },
                        },
                      );
                      warnings = result.warnings;
                    } else {
                      await invoke("append_scope", {
                        client,
                        scope: s.id,
                        job: Number(linked),
                        revision: withRevision,
                        changes: withRevision
                          ? {
                              title: brief,
                              priority: rank ? Number(rank) : null,
                            }
                          : null,
                      });
                    }
                    await refreshJobs();
                    setAdding(null);
                    setMessage(
                      ["Encargo incorporado al scope.", ...warnings].join(" "),
                    );
                  } catch (e) {
                    setError(String(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label>
                  Encargo
                  <select
                    value={linked}
                    required
                    onChange={(e) => setLinked(e.target.value)}
                  >
                    <option value="">Seleccionar</option>
                    <option value="new">Crear un encargo nuevo</option>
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
                {linked === "new" ? (
                  <>
                    <label>
                      Nombre del encargo nuevo
                      <input
                        required
                        value={newTitle}
                        maxLength={newFolder ? 72 : 240}
                        onChange={(e) => setNewTitle(e.target.value)}
                      />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={newFolder}
                        onChange={(e) => setNewFolder(e.target.checked)}
                      />{" "}
                      Crear carpeta
                    </label>
                  </>
                ) : (
                  <label>
                    <input
                      type="checkbox"
                      checked={withRevision}
                      onChange={(e) => setWithRevision(e.target.checked)}
                    />{" "}
                    Registrar revisión asociada
                  </label>
                )}
                {linked !== "new" && withRevision && (
                  <>
                    <label>
                      Instrucciones del ajuste
                      <input
                        required
                        maxLength={240}
                        value={brief}
                        onChange={(e) => setBrief(e.target.value)}
                      />
                    </label>
                    <label>
                      Prioridad del ajuste
                      <input
                        type="number"
                        min="1"
                        max="99"
                        value={rank}
                        onChange={(e) => setRank(e.target.value)}
                      />
                    </label>
                  </>
                )}
                <button disabled={busy}>Guardar incorporación</button>
              </form>
            )}
          </details>
        </article>
      ))}
    </div>
  );
}
