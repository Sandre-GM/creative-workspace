import { useEffect, useState, useRef, useLayoutEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { version } from "../package.json";
import { ArrowLeft, BriefcaseBusiness, Folder, Plus, Settings as SettingsIcon } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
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
import { StorageScanProgress } from "./StorageScanProgress";
import { ToastProvider, useToast } from "./ui/Toast";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { FormField, TextInput } from "./ui/FormField";
import { InlineAlert } from "./ui/Feedback";
import { CleanupReview, type CleanupSession, type StartCleanup } from "./CleanupReview";
import { Settings } from "./Settings";

type Module = "jobs" | "storage";
type Position = { element: Element | null; top: number };

function currentPosition(work: HTMLElement | null, element = document.activeElement): Position {
  return { element, top: work?.scrollTop ?? 0 };
}
function restorePosition(work: HTMLElement | null, position: Position | null, fallback: string) {
  const element = position?.element;
  const target = element instanceof HTMLElement && work?.contains(element) && !element.closest("[hidden]")
    ? element
    : work?.querySelector<HTMLElement>(`#${CSS.escape(element?.id || fallback)}`)
      ?? work?.querySelector<HTMLElement>(`#${fallback}`);
  target?.focus({ preventScroll: position !== null });
  if (work) work.scrollTop = position?.top ?? 0;
}

// Each visited client keeps its React state in one stable portal. Only the
// active portal is attached, so legacy IDs and keyboard targets stay unique.
function ClientWorkspace({ outlet, children }: { outlet: HTMLDivElement | null; children: ReactNode }) {
  const [host] = useState(() => document.createElement("div"));
  const scroll = useRef(0);
  useLayoutEffect(() => {
    if (!outlet) return;
    host.className = "h-full min-w-0";
    outlet.append(host);
    const work = host.querySelector<HTMLElement>("[data-work-scroll]");
    if (work) work.scrollTop = scroll.current;
    return () => {
      scroll.current = work?.scrollTop ?? 0;
      host.remove();
    };
  }, [host, outlet]);
  return createPortal(children, host);
}

function ClientView({ client, active, scopeDrafts, onScopeBusy, storageScan, scanClient, laboratory }: {
  client: Client;
  active: boolean;
  scopeDrafts: Map<number, ScopeDraft>;
  onScopeBusy: (busy: boolean) => void;
  storageScan: StorageScan;
  scanClient: string;
  laboratory: boolean;
}) {
  const [trail, setTrail] = useState<number[]>([]);
  const [tab, setTab] = useState<Module>("jobs");
  const [detailModule, setDetailModule] = useState<Module>("jobs");
  const [storageVisited, setStorageVisited] = useState(false);
  const detail = trail.at(-1) ?? null;
  const showDetail = detail !== null && tab === detailModule;
  const work = useRef<HTMLDivElement>(null);
  const moduleScroll = useRef({ jobs: 0, storage: 0 });
  const switchingModule = useRef(false);
  const [originScope, setOriginScope] = useState<number | null>(null);
  const [historyEntry, setHistoryEntry] = useState<HistoryEntry | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [periods, setPeriods] = useState<ScopeMembership[]>([]);
  const [cleanup, setCleanup] = useState<(CleanupSession & { observation: number; policyVersion: number; nativeReview?: number }) | null>(null);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const cleanupResume = useRef<HTMLButtonElement>(null);
  const [inventoryVersion, setInventoryVersion] = useState(0);
  const [policyVersion, setPolicyVersion] = useState(0);
  const observation = storageScan.observations[client.id] ?? 0;
  const clientScanning = storageScan.active?.client === client.id;
  const startCleanup: StartCleanup = (session) => {
    if (cleanup || clientScanning) return;
    const open = (nativeReview?: number) => {
      setCleanup({ ...session, observation, policyVersion, nativeReview });
      setCleanupOpen(true);
    };
    if (label === "actualizacion-prueba" || label === "actualizacion-estable") {
      void invoke<number>("update_review_begin", { client: client.id }).then(open, error => notify("error", String(error)));
    } else open();
  };
  function refreshInventory() {
    setInventoryVersion(version => version + 1);
  }
  function cleanupPolicyChanged() {
    setPolicyVersion(version => version + 1);
    refreshInventory();
  }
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
    if (switchingModule.current) {
      switchingModule.current = false;
      if (work.current) work.current.scrollTop = moduleScroll.current[tab];
    } else if (showDetail) {
      work.current?.querySelector<HTMLElement>("#detail-title")?.focus({ preventScroll: true });
      if (work.current) work.current.scrollTop = 0;
    } else if (detailOrigin.current) {
      restorePosition(work.current, detailOrigin.current,
        tab === "storage" ? "storage-heading" : historyEntry ? "history-heading" : "jobs-heading");
      detailOrigin.current = null;
    }
  }, [detail, showDetail, tab]);
  useLayoutEffect(() => {
    if (!historyNavigation.current) return;
    historyNavigation.current = false;
    if (historyEntry) {
      restorePosition(work.current, historyEntry.scope === null ? historyPosition.current : null, "history-heading");
    } else {
      restorePosition(work.current, jobsPosition.current, "jobs-heading");
    }
  }, [historyEntry]);
  function selectModule(next: Module) {
    if (next === tab || scopeWrite.current) return;
    moduleScroll.current[tab] = work.current?.scrollTop ?? 0;
    switchingModule.current = true;
    if (next === "storage") setStorageVisited(true);
    setTab(next);
  }

  function openJob(id: number, scope: number | null = null, trigger?: HTMLElement) {
    detailOrigin.current = currentPosition(work.current, trigger);
    setOriginScope(scope);
    setDetailModule(tab);
    setTrail([id]);
  }
  function openHistory(trigger: HTMLElement, scope?: number) {
    if (!historyEntry) jobsPosition.current = currentPosition(work.current, trigger);
    else if (historyEntry.scope === null) historyPosition.current = currentPosition(work.current, trigger);
    historyNavigation.current = true;
    setHistoryEntry({ scope: scope ?? null });
  }
  function returnToJobs() {
    if (historyEntry?.scope === null) historyPosition.current = currentPosition(work.current);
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
  const notify = useToast();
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
  }, [client.id, observation]);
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
    try {
      await invoke(command, args);
      notify("success", command === "retire_job" ? "Registro restaurado." : "Carpeta actualizada.");
    } catch (e) {
      setError(String(e));
    } finally {
      await refreshAfterChange();
      setBusy(false);
    }
  }
  const selected = jobs.find((j) => j.id === detail);
  const scopesPanel = selected && (scopes.length || selected.scopes || periods.some(period => period.job === selected.id)) ? (
    <JobScopes client={client.id} job={selected} scopes={scopes}
      periods={periods.filter((period) => period.job === selected.id)} refresh={refresh} onBusy={setScopeBusy} />
  ) : null;
  return (
    <div className="grid h-full min-w-0 grid-rows-[auto_minmax(0,1fr)]">
      <div>
      <header className="cw-ui flex min-h-cw-header min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-cw-border-subtle bg-cw-surface-primary px-4 py-2 min-[640px]:px-6">
        <div className="min-w-0 flex-1 basis-40">
          <p className="text-cw-section">{client.name}</p>
          <p className="text-cw-caption text-cw-text-secondary [overflow-wrap:anywhere]">{laboratory && "Laboratorio / "}{client.root}</p>
        </div>
        <nav aria-label="Módulos del espacio" className="flex flex-wrap items-center gap-1 rounded-cw-full bg-cw-surface-secondary p-1">
          <Button icon={BriefcaseBusiness} size="compact" variant={tab === "jobs" ? "outline" : "ghost"}
            className="aria-[current=page]:bg-cw-surface-selected"
            aria-current={tab === "jobs" ? "page" : undefined} disabled={scopeWriting}
            onClick={() => selectModule("jobs")}>Encargos</Button>
          <Button icon={Folder} size="compact" variant={tab === "storage" ? "outline" : "ghost"}
            className="aria-[current=page]:bg-cw-surface-selected"
            aria-current={tab === "storage" ? "page" : undefined} disabled={scopeWriting}
            onClick={() => selectModule("storage")}>Archivos</Button>
        </nav>
      </header>
      <StorageScanProgress scan={storageScan} clientName={scanClient} restricted={clientScanning} />
      </div>
      <div ref={work} data-work-scroll className="cw-work-area min-h-0 min-w-0 overflow-auto">
      {cleanup && !cleanupOpen && <div className="cw-ui sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-cw-md border border-cw-border-subtle bg-cw-surface-primary p-3">
        <p role="status">Hay una revisión de limpieza en pausa en este espacio.</p>
        <Button ref={cleanupResume} variant="primary" size="compact" disabled={clientScanning && storageScan.active?.source !== "cleanup"}
          onClick={() => setCleanupOpen(true)}>Reanudar revisión</Button>
      </div>}
      {selected && (
        <main key={selected.id} hidden={!showDetail} className="cw-ui jobDetail bg-transparent">
          <Button
            icon={ArrowLeft}
            variant="ghost"
            size="compact"
            className="-ms-3 mb-2"
            disabled={scopeWriting}
            onClick={() => {
              if (scopeWrite.current) return;
              setTrail((path) =>
                path.at(-1) === selected.id ? path.slice(0, -1) : path,
              );
            }}
          >
            Volver{" "}
            {trail.length > 1
              ? "a la ficha anterior"
              : originScope !== null
                ? `al scope #${originScope}`
                : historyEntry && tab === "jobs"
                  ? "al historial"
                  : tab === "storage"
                    ? "a archivos"
                    : "a encargos"}
          </Button>
          <div className="mb-4 grid items-start gap-3 min-[950px]:grid-cols-[minmax(0,1fr)_minmax(0,auto)]">
            <div className="min-w-0">
              <p className="mb-1 text-cw-caption text-cw-text-secondary">
                #{selected.id} · {selected.day}{selected.priority && ` · P${selected.priority}`}
              </p>
              <h1 id="detail-title" tabIndex={-1} className="text-cw-page">{selected.name}</h1>
              <JobContextSummary job={selected} illustrated />
            </div>
            <JobAdmin job={selected} client={client.id} refresh={refresh} mutationBlocked={clientScanning} />
          </div>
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
              inventoryVersion={inventoryVersion}
              startCleanup={startCleanup}
              reviewPending={cleanup !== null}
              onPolicyChanged={cleanupPolicyChanged}
              scopesPanel={scopesPanel}
            />
        </main>
      )}
      <main hidden={showDetail}>
        {storageVisited && <div hidden={tab !== "storage"}>
          <Storage client={client.id} active={active && tab === "storage" && !showDetail}
            laboratory={laboratory}
            openJob={openJob} storageScan={storageScan} startCleanup={startCleanup}
            inventoryVersion={inventoryVersion} reviewPending={cleanup !== null} onPolicyChanged={() => {
              cleanupPolicyChanged();
              void refreshAfterChange();
            }} />
        </div>}
        <div hidden={tab !== "jobs"}>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {loading && <p className="cw-ui bg-transparent" role="status">Cargando…</p>}
          {!loading && !error && !jobs.length && !historyEntry && (
            <p className="cw-ui bg-transparent text-cw-text-secondary">Aún no hay encargos en este espacio.</p>
          )}
          <JobBrowser
            hidden={historyEntry !== null}
            headerAction={
              <JobCreate
                client={client.id}
                jobs={jobs}
                scopes={scopes}
                disabled={loading || busy || clientScanning}
                refresh={refreshAfterChange}
                onRegistered={(warnings) => {
                  notify("success", "Encargo registrado.");
                  if (warnings.length) notify("warning", warnings.join(" "));
                }}
              />
            }
            context={
              <Scopes
                history={scopes}
                periods={periods}
                openJob={openJob}
                client={client.id}
                jobs={jobs}
                refreshJobs={refresh}
                drafts={scopeDrafts}
                loading={loading}
                mutationBlocked={clientScanning}
                onBusy={setScopeBusy}
                entry={historyEntry}
                openHistory={openHistory}
                returnToJobs={returnToJobs}
                resumeHistory={resumeHistory}
              />
            }
            jobs={jobs}
            scopes={scopes}
            client={client.id}
            mutationBlocked={clientScanning}
            open={openJob}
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
      </main>
      {cleanup && <>
        <CleanupReview client={client.id} clientName={client.name} job={cleanup.job} rows={cleanup.rows}
          returnFocus={cleanup.returnFocus} open={active && cleanupOpen} storageScan={storageScan}
          invalidated={cleanup.observation !== observation || cleanup.policyVersion !== policyVersion}
          onSuspend={() => {
            setCleanupOpen(false);
            requestAnimationFrame(() => cleanupResume.current?.focus({ preventScroll: true }));
          }}
          onRefresh={() => { refreshInventory(); void refreshAfterChange(); }}
          onClose={(stale, abandoned, needsAnalysis, finished) => {
            cleanup.onClose(stale, abandoned, needsAnalysis, finished);
            if (cleanup.nativeReview !== undefined) {
              void invoke("update_review_end", { client: client.id, id: cleanup.nativeReview })
                .catch(error => notify("error", String(error)));
            }
            setCleanup(null);
            setCleanupOpen(false);
            refreshInventory();
            if (needsAnalysis) void refreshAfterChange();
            requestAnimationFrame(() => {
              if (document.activeElement !== document.body) return;
              const target = showDetail ? "detail-title" : tab === "storage" ? "storage-heading"
                : historyEntry ? "history-heading" : "jobs-heading";
              work.current?.querySelector<HTMLElement>(`#${target}`)?.focus({ preventScroll: true });
            });
          }} />
      </>}
      </div>
    </div>
  );
}

function App({ initial, laboratory }: { initial: Client[]; laboratory: boolean }) {
  const storageScan = useStorageScan();
  const scopeDrafts = useRef(new Map<number, ScopeDraft>());
  const [scopeBusy, setScopeBusy] = useState(false);
  const [clients, setClients] = useState<Client[]>(initial);
  const scanClient = clients.find(client => client.id === storageScan.active?.client)?.name ?? "";
  const [active, setActive] = useState<number | null>(initial[0]?.id ?? null);
  const [visited, setVisited] = useState(() => new Set(initial.slice(0, 1).map(client => client.id)));
  const [outlet, setOutlet] = useState<HTMLDivElement | null>(null);
  const [creating, setCreating] = useState(!initial.length);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsVisited, setSettingsVisited] = useState(false);
  const [name, setName] = useState("");
  const [root, setRoot] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const clientName = useRef<HTMLInputElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (creating && !settingsOpen) clientName.current?.focus();
  }, [creating, settingsOpen]);

  function selectClient(id: number) {
    setVisited(previous => previous.has(id) ? previous : new Set([...previous, id]));
    setActive(id);
    setCreating(false);
    setSettingsOpen(false);
    setError("");
  }
  async function pick() {
    setBusy(true);
    setError("");
    if (!laboratory) setRoot("");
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
      selectClient(id);
      setRoot("");
      setName("");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid h-dvh min-w-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-cw-surface-canvas min-[640px]:grid-cols-[clamp(160px,25vw,var(--spacing-cw-sidebar))_minmax(0,1fr)] min-[640px]:grid-rows-1">
      <aside className="cw-ui grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-2 border-b border-cw-border-subtle bg-cw-surface-primary p-3 min-[640px]:gap-4 min-[640px]:border-e min-[640px]:border-b-0 min-[640px]:p-4">
        <div className="px-1">
          <BrandLogo />
        </div>
        <nav aria-label="Espacios de clientes" className="max-h-[min(22dvh,124px)] min-w-0 overflow-auto p-1 min-[640px]:max-h-none">
          <p className="mb-2 px-2 text-cw-caption text-cw-text-secondary">Clientes</p>
          <div className="grid gap-1">
          {clients.map((c) => (
            <Button
              key={c.id}
              variant="ghost"
              size="compact"
              className="w-full justify-start rounded-cw-md px-2 text-start aria-[current=page]:bg-cw-surface-selected"
              disabled={busy || scopeBusy}
              aria-current={!settingsOpen && !creating && c.id === active ? "page" : undefined}
              onClick={() => selectClient(c.id)}
            >
              {c.name}
            </Button>
          ))}
          </div>
        </nav>
        <div className="grid justify-items-start gap-2 border-t border-cw-border-divider pt-2">
          <Button icon={Plus} variant="outline" size="compact" className="w-full px-2! whitespace-nowrap" disabled={busy || scopeBusy}
            onClick={() => {
              setCreating(true);
              setSettingsOpen(false);
              setError("");
              clientName.current?.focus();
            }}>Nuevo espacio</Button>
          <Button ref={settingsButton} icon={SettingsIcon} variant="ghost" size="compact"
            className="w-full rounded-cw-md px-2! whitespace-nowrap aria-[current=page]:bg-cw-surface-selected"
            title="Configuración" aria-current={settingsOpen ? "page" : undefined}
            disabled={busy || scopeBusy} onClick={() => { setSettingsVisited(true); setSettingsOpen(true); }}>Configuración</Button>
          <p className="hidden text-cw-caption text-cw-text-secondary min-[640px]:block">
            {label === "actualizacion-prueba" ? "Prueba aislada de actualización"
              : <>{laboratory && "Laboratorio local · "}{version}</>}
          </p>
        </div>
      </aside>
      <div className="relative min-h-0 min-w-0">
        {settingsVisited && (
          <div className={settingsOpen ? "grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]" : "hidden"}>
            <div>{settingsOpen && <StorageScanProgress scan={storageScan} clientName={scanClient} />}</div>
            <Settings active={settingsOpen} back={() => {
              setSettingsOpen(false);
              if (!creating) settingsButton.current?.focus();
            }} />
          </div>
        )}
        {creating && !settingsOpen && (
          <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]">
          <div><StorageScanProgress scan={storageScan} clientName={scanClient} /></div>
          <main className="cw-ui h-full overflow-auto p-6">
            <h1 className="text-cw-page">Nuevo espacio</h1>
            <form className="mt-4 grid w-full max-w-cw-modal-standard gap-4 rounded-cw-lg border border-cw-border-subtle bg-cw-surface-primary p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              {error && <InlineAlert tone="danger" title={error} urgent />}
              <FormField label={laboratory ? "Nombre del cliente ficticio" : "Nombre del cliente"} id="client" required>
                {(field) => <TextInput {...field} ref={clientName} maxLength={90} value={name}
                  onChange={(e) => setName(e.target.value)} />}
              </FormField>
              <div className="grid justify-items-start gap-2">
                <p className="text-cw-label">{laboratory ? "Carpeta raíz de prueba" : "Carpeta del espacio"}</p>
                <p className="text-cw-text-secondary">
                  {laboratory ? "Elige una carpeta vacía dentro de Laboratorio. Para tu primer espacio puedes usar Estudio Demo."
                    : "Elige una carpeta local vacía para guardar los archivos de este espacio."}
                </p>
                <Button icon={Folder} variant="outline" disabled={busy}
                  onClick={() => void pick()}>Seleccionar carpeta…</Button>
                {root && <p className="min-w-0 text-cw-text-secondary [overflow-wrap:anywhere]">{laboratory && "Laboratorio / "}{root}</p>}
              </div>
              <div><Button type="submit" variant="primary" disabled={busy || !root || !name.trim()}>Crear espacio</Button></div>
            </form>
          </main>
          </div>
        )}
        <div ref={setOutlet} className="absolute inset-0 min-w-0 empty:hidden" />
        {clients.filter(client => visited.has(client.id)).map(client => {
          const shown = !settingsOpen && !creating && client.id === active;
          return (
            <ClientWorkspace key={client.id} outlet={shown ? outlet : null}>
              <ClientView client={client} active={shown} scopeDrafts={scopeDrafts.current}
                onScopeBusy={setScopeBusy} storageScan={storageScan} scanClient={scanClient} laboratory={laboratory} />
            </ClientWorkspace>
          );
        })}
      </div>
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
function windowLabel() {
  try { return getCurrentWindow().label; } catch { return "main"; }
}
const label = windowLabel();
const laboratory = label === "laboratorio-principal";
root.render(<ToastProvider>{label === "laboratorio" ? <main><h1>Laboratorio de almacenamiento</h1><SupervisedLab standalone /></main> :
  <Startup laboratory={laboratory}>{(initial) => <App initial={initial} laboratory={laboratory || label === "actualizacion-prueba"} />}</Startup>}
  </ToastProvider>,
);
