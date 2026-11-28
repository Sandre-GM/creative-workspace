import { useEffect, useState, useRef, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { SourcePicker, requestLabels, type RequestKind } from "./JobRequest";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { SupervisedLab } from "./SupervisedLab";
import { Storage } from "./Storage";
import { JobBrowser } from "./JobBrowser";
import { JobAdmin } from "./JobAdmin";
import "./style.css";
import { JobDetail } from "./JobDetail";
import { dailyScope } from "./dailyScope";
import { Scopes, type Scope } from "./Scopes";

import { Startup, type Client } from "./Startup";
import { Badges, type Job } from "./JobState";
function ClientView({ client }: { client: Client }) {
  const [trail, setTrail] = useState<number[]>([]);
  const detail = trail.at(-1) ?? null;

  const [tab, setTab] = useState<"jobs" | "scopes" | "storage">("jobs");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [scopes, setScopes] = useState<Scope[]>([]),
    [selection, setSelection] = useState<string | null>(null),
    [instructions, setInstructions] = useState(""),
    [token, setToken] = useState(() => crypto.randomUUID());
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  const { today, suggested } = dailyScope(scopes, now);
  const destination = selection ?? suggested;
  const origin = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (detail !== null) {
      document.getElementById("detail-title")?.focus();
    } else if (origin.current) {
      const previous = origin.current;
      origin.current = null;
      (previous.isConnected
        ? previous
        : document.getElementById("jobs-heading")
      )?.focus();
    }
  }, [detail]);
  function openJob(id: number) {
    origin.current = document.activeElement as HTMLElement;
    setTrail([id]);
  }
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<RequestKind>("new");
  const [source, setSource] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const refreshSequence = useRef(0);
  const refresh = async () => {
    const sequence = ++refreshSequence.current;
    try {
      const [rows, history] = await Promise.all([
        invoke<Job[]>("jobs", { client: client.id }),
        invoke<Scope[]>("list_scopes", { client: client.id }),
      ]);
      if (sequence !== refreshSequence.current) return;
      setJobs(rows);
      setScopes(history);
    } catch (e) {
      if (sequence === refreshSequence.current) throw e;
    }
  };
  useEffect(() => {
    refresh()
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [client.id]);
  async function change(command: string, args: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await invoke<{ warnings?: string[] } | number>(
        command,
        args,
      );
      if (command === "retire_job") setMessage("Registro restaurado.");
      else if (command !== "retry_job") {
        setName("");
        setMessage(
          [
            "Encargo registrado.",
            ...(typeof result === "object" ? (result.warnings ?? []) : []),
          ].join(" "),
        );
        setToken(crypto.randomUUID());
        setInstructions("");
        setKind("new");
        setSource(null);
        if (destination === "new") setSelection(null);
      } else setMessage("Carpeta actualizada.");
    } catch (e) {
      setError(String(e));
    } finally {
      try {
        await refresh();
      } catch (e) {
        setError(String(e));
      }
      setBusy(false);
    }
  }
  const selected = jobs.find((j) => j.id === detail);
  return (
    <>
      {selected && (
        <main key={selected.id}>
          <button
            className="secondary"
            onClick={() =>
              setTrail((path) =>
                path.at(-1) === selected.id ? path.slice(0, -1) : path,
              )
            }
          >
            ← Volver a{" "}
            {trail.length > 1
              ? "la ficha anterior"
              : tab === "scopes"
                ? "scopes"
                : tab === "storage"
                  ? "archivos"
                  : "encargos"}
          </button>
          <div className="context detailContext">
            {client.name} · #{selected.id} · {selected.day}
          </div>
          <h1 id="detail-title" tabIndex={-1}>
            {selected.name}
          </h1>
          <Badges job={selected} />
          <JobAdmin job={selected} client={client.id} refresh={refresh} />
          {selected.lifecycle !== "removed" && (
            <JobDetail
              client={client.id}
              record={selected}
              source={jobs.find(j => j.id === selected.source_id)}
              openSource={(id) => {
                setTrail((path) =>
                  path.at(-1) === selected.id ? [...path, id] : path,
                );
              }}
              refresh={refresh}
            />
          )}
        </main>
      )}
      <main hidden={!!selected}>
        <div className="context">Espacio de cliente</div>
        <h1>{client.name}</h1>
        <p className="path">Laboratorio / {client.root}</p>
        <div className="actions">
          <button
            className={tab === "jobs" ? "" : "secondary"}
            onClick={() => setTab("jobs")}
          >
            Encargos
          </button>
          <button
            className={tab === "scopes" ? "" : "secondary"}
            onClick={() => setTab("scopes")}
          >
            Scopes
          </button>
          <button
            className={tab === "storage" ? "" : "secondary"}
            onClick={() => setTab("storage")}
          >
            Archivos
          </button>
        </div>
        {tab === "storage" && !selected && (
          <Storage client={client.id} root={client.root} openJob={openJob} />
        )}
        <div hidden={tab !== "jobs"}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!destination) return;
              if (destination === "new")
                void change("save_scope", {
                  client: client.id,
                  token,
                  original: instructions,
                  items: [
                    {
                      title: name,
                      kind,
                      job: source,
                      priority: null,
                      folder: true,
                    },
                  ],
                });
              else
                void change("new_scope_job", {
                  client: client.id,
                  scope: destination === "independent" ? null : Number(destination),
                  input: { name, token, folder: true, relation: kind === "new" ? null : { kind, source } },
                });
            }}
          >
            <label>Tipo de solicitud
              <select value={kind} onChange={e => {setKind(e.target.value as RequestKind); setSource(null);}}>
                {Object.entries(requestLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {kind !== "new" && <SourcePicker key={kind} jobs={jobs} kind={kind} value={source} onChange={setSource} />}
            <label htmlFor="job">Nombre del encargo</label>
            <div className="flex flex-wrap gap-2">
              <input
                id="job"
                required
                maxLength={72}
                value={name}
                placeholder="Cartel de temporada"
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <label>
              Scope del encargo
              <select
                required
                value={destination}
                onChange={(e) => setSelection(e.target.value)}
              >
                <option value="" disabled>
                  Elige un scope o registro independiente
                </option>
                <option value="independent">Encargo independiente</option>
                {scopes.map((s) => (
                  <option key={s.id} value={s.id}>
                    Scope #{s.id} ·{" "}
                    {new Date(s.created).toLocaleDateString("es-MX")}
                    {today.some((t) => t.id === s.id) ? " · Hoy" : ""}
                  </option>
                ))}
                <option value="new">Crear un scope nuevo</option>
              </select>
            </label>
            {destination === "new" && (
              <label>
                Instrucciones originales del scope
                <textarea
                  maxLength={100000}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                />
              </label>
            )}
            <button disabled={busy || loading || !destination}>
              Registrar encargo
            </button>
          </form>
          <p role="status" className="feedback">
            {message}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <h2 id="jobs-heading" tabIndex={-1}>
            Encargos <span>{jobs.length}</span>
          </h2>
          {loading ? (
            <p>Cargando…</p>
          ) : (
            !error &&
            !jobs.length && <p>Aún no hay encargos en este espacio.</p>
          )}
          <JobBrowser
            jobs={jobs}
            scopes={scopes}
            client={client.id}
            open={openJob}
            onError={setError}
            restore={(job) =>
              void change("retire_job", {
                client: client.id,
                job,
                target: "current",
              })
            }
            retry={(job) =>
              void change("retry_job", { client: client.id, job })
            }
          />
        </div>
        <div hidden={tab !== "scopes"}>
          <Scopes
            history={scopes}
            openJob={openJob}
            client={client.id}
            jobs={jobs}
            refreshJobs={refresh}
          />
        </div>
      </main>
    </>
  );
}

function App({ initial }: { initial: Client[] }) {
  const [clients, setClients] = useState<Client[]>(initial);
  const [active, setActive] = useState<number | null>(initial[0]?.id ?? null);
  const [creating, setCreating] = useState(!initial.length);
  const [name, setName] = useState("");
  const [root, setRoot] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const current = clients.find((c) => c.id === active);
  async function pick() {
    setBusy(true);
    setError("");
    try {
      const path = await invoke<string | null>("pick_root");
      if (path) setRoot(path);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      const id = await invoke<number>("create_client", { name, root });
      setClients(await invoke<Client[]>("clients"));
      setActive(id);
      setCreating(false);
      setRoot("");
      setName("");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="shell">
      <aside>
        <header>
          Creative
          <br />
          Workspace<span className="dot">.</span>
        </header>
        <div className="context">Clientes</div>
        <nav>
          {clients.map((c) => (
            <button
              key={c.id}
              disabled={busy}
              aria-current={!creating && c.id === active ? "page" : undefined}
              onClick={() => {
                setCreating(false);
                setActive(c.id);
                setError("");
              }}
            >
              {c.name}
            </button>
          ))}
        </nav>
        <button
          className="add"
          disabled={busy}
          onClick={() => {
            setCreating(true);
            setError("");
          }}
        >
          + Nuevo espacio
        </button>
        <footer>Laboratorio local · PoC 0.4.6</footer>
      </aside>
      <section>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {creating ? (
          <main>
            <div className="context">Clientes</div>
            <h1>Nuevo espacio</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <label htmlFor="client">Nombre del cliente ficticio</label>
              <input
                id="client"
                required
                maxLength={90}
                value={name}
                placeholder="Estudio Bruma"
                onChange={(e) => setName(e.target.value)}
              />
              <label>Carpeta raíz de prueba</label>
              <p>
                Elige una carpeta vacía dentro de Laboratorio. Para tu primer
                espacio puedes usar Estudio Demo.
              </p>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void pick()}
              >
                Seleccionar carpeta…
              </button>
              {root && <p className="path">Laboratorio / {root}</p>}
              <div className="mt-6">
                <button disabled={busy || !root || !name.trim()}>
                  Crear espacio
                </button>
              </div>
            </form>
          </main>
        ) : current ? (
          <ClientView key={current.id} client={current} />
        ) : null}
      </section>
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
function labWindow() {
  try { return getCurrentWindow().label === "laboratorio"; } catch { return false; }
}
root.render(labWindow() ? <main><h1>Laboratorio de almacenamiento</h1><SupervisedLab standalone /></main> :
  <Startup>{(initial) => <App initial={initial} />}</Startup>,
);
