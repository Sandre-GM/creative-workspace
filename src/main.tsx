import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { JobBrowser } from "./JobBrowser";
import { JobAdmin } from "./JobAdmin";
import "./style.css";
import { JobDetail } from "./JobDetail";
import { Scopes } from "./Scopes";

import { Startup, type Client } from "./Startup";
import { Badges, type Job } from "./JobState";
function ClientView({ client }: { client: Client }) {
  const [detail, setDetail] = useState<number | null>(null);

  const [tab, setTab] = useState<"jobs" | "scopes">("jobs");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const refresh = async () =>
    setJobs(await invoke<Job[]>("jobs", { client: client.id }));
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
      await invoke(command, args);
      if (command === "register_job") {
        setName("");
        setMessage("Encargo registrado.");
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
        <main>
          <button
            className="secondary"
            onClick={() => {
              setDetail(null);
              requestAnimationFrame(() =>
                document.getElementById("job-" + selected.id)?.focus(),
              );
            }}
          >
            ← Volver a encargos
          </button>
          <div className="context detailContext">
            {client.name} · #{selected.id} · {selected.day}
          </div>
          <h1 id="detail-title" tabIndex={-1}>
            {selected.name}
          </h1>
          <Badges job={selected} />
          <JobAdmin
            key={selected.id}
            job={selected}
            client={client.id}
            refresh={refresh}
          />
          {selected.lifecycle !== "removed" && (
            <JobDetail
              key={selected.id}
              client={client.id}
              record={selected}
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
        </div>
        <div hidden={tab !== "jobs"}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void change("register_job", { client: client.id, name });
            }}
          >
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
              <button disabled={busy || loading}>Registrar encargo</button>
            </div>
            <small>
              Admite acentos y caracteres Unicode. Cada alta crea un encargo
              independiente.
            </small>
          </form>
          <p role="status" className="feedback">
            {message}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <h2>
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
            client={client.id}
            open={setDetail}
            onError={setError}
            retry={(job) =>
              void change("retry_job", { client: client.id, job })
            }
          />
        </div>
        <div hidden={tab !== "scopes"}>
          <Scopes client={client.id} jobs={jobs} refreshJobs={refresh} />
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
        <footer>Laboratorio local · PoC 0.3.3</footer>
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
createRoot(document.getElementById("root")!).render(
  <Startup>{(initial) => <App initial={initial} />}</Startup>,
);
