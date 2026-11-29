import { useEffect, useState, useRef, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { JobCreate } from "./JobCreate";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { SupervisedLab } from "./SupervisedLab";
import { Storage } from "./Storage";
import { JobBrowser } from "./JobBrowser";
import { JobAdmin } from "./JobAdmin";
import "./style.css";
import { JobDetail } from "./JobDetail";
import { JobScopes } from "./JobScopes";
import { Scopes, type Scope, type ScopeDraft } from "./Scopes";
import type { ScopeMembership } from "./scopeMemberships";
import type { HistoryEntry } from "./WorkHistory";

import { Startup, type Client } from "./Startup";
import type { Job } from "./JobState";
import { JobContextSummary } from "./JobContextView";
import { useStorageScan, type StorageScan } from "./useStorageScan";

type Position = { element: HTMLElement | null; x: number; y: number };
function currentPosition(element: HTMLElement | null = document.activeElement as HTMLElement | null): Position {
  return { element, x: window.scrollX, y: window.scrollY };
}
function restorePosition(position: Position | null, fallback: string) {
  const element = position?.element;
  const target = (element?.isConnected ? element : element?.id ? document.getElementById(element.id) : null)
    ?? document.getElementById(fallback);
  target?.focus({ preventScroll: position !== null });
  if (position) window.scrollTo(position.x, position.y);
}

function ClientView({ client, scopeDrafts, onScopeBusy, storageScan }: {
  client: Client;
  scopeDrafts: Map<number, ScopeDraft>;
  onScopeBusy: (busy: boolean) => void;
  storageScan: StorageScan;
}) {
  const [trail, setTrail] = useState<number[]>([]);
  const detail = trail.at(-1) ?? null;

  const [tab, setTab] = useState<"jobs" | "storage">("jobs");
  const [originScope, setOriginScope] = useState<number | null>(null);
  const [historyEntry, setHistoryEntry] = useState<HistoryEntry | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [periods, setPeriods] = useState<ScopeMembership[]>([]);
  const [scopeWriting, setScopeWriting] = useState(false);
  const scopeWrite = useRef(false);
  function setScopeBusy(busy: boolean) {
    scopeWrite.current = busy;
    setScopeWriting(busy);
    onScopeBusy(busy);
  }
  const detailOrigin = useRef<Position | null>(null);
  const jobsPosition = useRef<Position | null>(null);
  const historyPosition = useRef<Position | null>(null);
  const historyNavigation = useRef(false);
  useLayoutEffect(() => {
    if (detail !== null) {
      document.getElementById("detail-title")?.focus();
    } else if (detailOrigin.current) {
      restorePosition(detailOrigin.current, historyEntry && tab === "jobs" ? "history-heading" : "jobs-heading");
      detailOrigin.current = null;
    }
  }, [detail]);
  useLayoutEffect(() => {
    if (!historyNavigation.current) return;
    historyNavigation.current = false;
    if (historyEntry) {
      restorePosition(historyEntry.scope === null ? historyPosition.current : null, "history-heading");
    } else {
      restorePosition(jobsPosition.current, "jobs-heading");
    }
  }, [historyEntry]);
  function openJob(id: number, scope: number | null = null, trigger?: HTMLElement) {
    detailOrigin.current = currentPosition(trigger);
    setOriginScope(scope);
    setTrail([id]);
  }
  function openHistory(trigger: HTMLElement, scope?: number) {
    if (!historyEntry) jobsPosition.current = currentPosition(trigger);
    else if (historyEntry.scope === null) historyPosition.current = currentPosition(trigger);
    historyNavigation.current = true;
    setHistoryEntry({ scope: scope ?? null });
  }
  function returnToJobs() {
    if (historyEntry?.scope === null) historyPosition.current = currentPosition();
    historyNavigation.current = true;
    setHistoryEntry(null);
  }
  function resumeHistory() {
    historyNavigation.current = true;
    setHistoryEntry({ scope: null });
  }
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const refreshSequence = useRef(0);
  const refresh = async () => {
    const sequence = ++refreshSequence.current;
    try {
      const [rows, history, memberships] = await Promise.all([
        invoke<Job[]>("jobs", { client: client.id }),
        invoke<Scope[]>("list_scopes", { client: client.id }),
        invoke<ScopeMembership[]>("list_scope_memberships", { client: client.id, job: null }),
      ]);
      if (sequence !== refreshSequence.current) return;
      setJobs(rows);
      setScopes(history);
      setPeriods(memberships);
    } catch (e) {
      if (sequence === refreshSequence.current) throw e;
    }
  };
  useEffect(() => {
    refresh()
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [client.id]);
  async function refreshAfterChange() {
    try {
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  }
  async function change(command: "retire_job" | "retry_job", args: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await invoke(command, args);
      setMessage(command === "retire_job" ? "Registro restaurado." : "Carpeta actualizada.");
    } catch (e) {
      setError(String(e));
    } finally {
      await refreshAfterChange();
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
            disabled={scopeWriting}
            onClick={() => {
              if (scopeWrite.current) return;
              setTrail((path) =>
                path.at(-1) === selected.id ? path.slice(0, -1) : path,
              );
            }}
          >
            ← Volver{" "}
            {trail.length > 1
              ? "a la ficha anterior"
              : originScope !== null
                ? `al scope #${originScope}`
                : historyEntry && tab === "jobs"
                  ? "al historial"
                  : tab === "storage"
                    ? "a archivos"
                    : "a encargos"}
          </button>
          <div className="context detailContext">
            {client.name} · #{selected.id} · {selected.day}
          </div>
          <h1 id="detail-title" tabIndex={-1}>
            {selected.name}
          </h1>
          <JobContextSummary job={selected} />
          <JobScopes client={client.id} job={selected} scopes={scopes}
            periods={periods.filter((period) => period.job === selected.id)} refresh={refresh} onBusy={setScopeBusy} />
          <JobAdmin job={selected} client={client.id} refresh={refresh} />
          {selected.lifecycle !== "removed" && (
            <JobDetail
              client={client.id}
              record={selected}
              source={jobs.find(j => j.id === selected.source_id)}
              openSource={(id) => {
                if (scopeWrite.current) return;
                setTrail((path) =>
                  path.at(-1) === selected.id ? [...path, id] : path,
                );
              }}
              refresh={refresh}
              storageScan={storageScan}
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
            className={tab === "storage" ? "" : "secondary"}
            onClick={() => setTab("storage")}
          >
            Archivos
          </button>
        </div>
        {tab === "storage" && !selected && (
          <Storage key={client.id} client={client.id} openJob={openJob} storageScan={storageScan} />
        )}
        <div hidden={tab !== "jobs"}>
          <p role="status" className="feedback">
            {message}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="jobSectionHeading" hidden={historyEntry !== null}>
            <h2 id="jobs-heading" tabIndex={-1}>
              Encargos <span>{jobs.length}</span>
            </h2>
            <JobCreate
              client={client.id}
              jobs={jobs}
              scopes={scopes}
              disabled={loading || busy}
              refresh={refreshAfterChange}
              onRegistered={(warnings) => {
                setError("");
                setMessage(["Encargo registrado.", ...warnings].join(" "));
              }}
            />
          </div>
          <Scopes
            history={scopes}
            periods={periods}
            openJob={openJob}
            client={client.id}
            jobs={jobs}
            refreshJobs={refresh}
            drafts={scopeDrafts}
            loading={loading}
            onBusy={setScopeBusy}
            entry={historyEntry}
            openHistory={openHistory}
            returnToJobs={returnToJobs}
            resumeHistory={resumeHistory}
          />
          <div hidden={historyEntry !== null}>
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
        </div>
      </main>
    </>
  );
}

function App({ initial }: { initial: Client[] }) {
  const storageScan = useStorageScan();
  const scopeDrafts = useRef(new Map<number, ScopeDraft>());
  const [scopeBusy, setScopeBusy] = useState(false);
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
              disabled={busy || scopeBusy}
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
          disabled={busy || scopeBusy}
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
          <ClientView key={current.id} client={current} scopeDrafts={scopeDrafts.current}
            onScopeBusy={setScopeBusy} storageScan={storageScan} />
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
