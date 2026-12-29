import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { ArrowLeft, Download, RefreshCw } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { formatSize } from "./presentation";
import { Button } from "./ui/Button";
import { FeedbackMessage, InlineAlert, LoadingIndicator } from "./ui/Feedback";
import { useToast } from "./ui/Toast";

type SettingsInfo = {
  version: string;
  schemaVersion: number;
  dataDirectory: string;
  environment: "operational" | "development" | "laboratory" | "update-acceptance";
  updatesEnabled?: boolean;
  updateCompleted?: string | null;
};

const environments: Record<SettingsInfo["environment"], string> = {
  operational: "Operativo",
  development: "Desarrollo",
  laboratory: "Laboratorio local",
  "update-acceptance": "Prueba aislada de actualización",
};

const updateMessages = {
  unavailable: "El servicio de actualizaciones todavía no está disponible en esta compilación.",
  unchecked: "Aún no se han buscado actualizaciones.",
  checking: "Buscando actualizaciones…",
  current: "La versión instalada está al día.",
  available: "Hay una actualización disponible.",
  downloading: "Descargando la actualización…",
  verifying: "Verificando el paquete descargado…",
  ready: "Paquete verificado. Preparado para instalar.",
  preparing: "Preparando instalación y verificando el respaldo…",
  prepared: "Respaldo verificado. Effic Work se cerrará al confirmar la instalación.",
  installing: "Instalación solicitada. Confirma en el diálogo de Windows.",
  error: "La actualización se interrumpió.",
};

type Release = { id?: number; version: string; notes?: string };
type Retry = "check" | "download" | "prepare";

export type UpdateState =
  | { stage: "unavailable" | "unchecked" | "checking" | "current" }
  | { stage: "available" | "verifying" | "ready" | "preparing" | "prepared" | "installing"; release: Release }
  | { stage: "downloading"; release: Release; received: number; total?: number }
  | { stage: "error"; detail: string; release?: Release; retry?: Retry };

export function UpdatePanel({ version, state, check, download, install, confirm, cancelPreparation, retry }: {
  version?: string;
  state: UpdateState;
  check?: () => void;
  download?: () => void;
  install?: () => void;
  confirm?: () => void;
  cancelPreparation?: () => void;
  retry?: () => void;
}) {
  const { stage } = state;
  const busy = stage === "checking" || stage === "downloading" || stage === "verifying" || stage === "preparing" || stage === "installing";
  const release = "release" in state ? state.release : undefined;
  const total = stage === "downloading" && state.total && state.total >= state.received ? state.total : undefined;

  return <section className={panel} aria-labelledby="settings-updates">
    <h2 id="settings-updates" className="text-cw-subheading font-cw-semibold">Actualizaciones</h2>
    <dl><Field label="Versión instalada">{version ?? "—"}</Field></dl>
    {stage === "error" ? <InlineAlert title={updateMessages.error} tone="danger" urgent>{state.detail}</InlineAlert>
      : busy ? <LoadingIndicator label={updateMessages[stage]} />
      : <FeedbackMessage tone={stage === "current" || stage === "ready" ? "success" : "neutral"}>
        <span id="update-status">{updateMessages[stage]}</span>
      </FeedbackMessage>}
    {release && <div className="grid gap-2 rounded-cw-md bg-cw-surface-secondary p-3 [overflow-wrap:anywhere]">
      <h3 className="text-cw-label">Versión {release.version}</h3>
      {release.notes && <div>
        <h4 className="text-cw-label">Notas de cambios</h4>
        <p className="whitespace-pre-wrap text-cw-text-secondary">{release.notes}</p>
      </div>}
    </div>}
    {stage === "downloading" && <div className="grid gap-1">
      <progress className="h-2 w-full accent-cw-brand-primary" aria-label="Progreso de descarga"
        max={total} value={total ? state.received : undefined} />
      <p className="text-cw-caption tabular-nums">{formatSize(state.received)}
        {total ? ` de ${formatSize(total)} · ${Math.floor(state.received * 100 / total)} %` : " descargados"}</p>
      <p className="text-cw-caption text-cw-text-secondary">Esta descarga no se puede cancelar desde Configuración.</p>
    </div>}
    <div className="flex flex-wrap gap-2">
      <Button icon={RefreshCw} variant="outline" onClick={check} loading={stage === "checking"}
        disabled={!check || busy || stage === "prepared"} aria-describedby={stage === "unavailable" ? "update-status" : undefined}>
        Buscar actualizaciones
      </Button>
      {stage === "available" && <Button icon={Download} variant="primary" onClick={download} disabled={!download}>Descargar</Button>}
      {stage === "ready" && <Button variant="primary" onClick={install} disabled={!install}>Revisar e instalar…</Button>}
      {stage === "prepared" && <>
        <Button variant="primary" onClick={confirm} disabled={!confirm}>Instalar actualización</Button>
        <Button variant="outline" onClick={cancelPreparation} disabled={!cancelPreparation}>Cancelar preparación</Button>
      </>}
      {stage === "error" && retry && <Button variant="outline" onClick={retry}>Reintentar</Button>}
    </div>
  </section>;
}

const panel = "grid min-w-0 content-start gap-3 rounded-cw-lg border border-cw-border-subtle bg-cw-surface-primary p-4 min-[640px]:p-5";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid gap-0.5">
    <dt className="text-cw-label">{label}</dt>
    <dd className="select-text text-cw-text-secondary [overflow-wrap:anywhere]">{children}</dd>
  </div>;
}

export function Settings({ back, active = true }: { back: () => void; active?: boolean }) {
  const title = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [metadata, setMetadata] = useState<{ info?: SettingsInfo; error?: string }>({});
  const [update, setUpdate] = useState<UpdateState>({ stage: "unavailable" });
  const sending = useRef(false);
  const notify = useToast();

  useLayoutEffect(() => { if (active) title.current?.focus(); }, [active]);
  useEffect(() => {
    let active = true;
    void invoke<SettingsInfo>("settings_info").then(
      async info => {
        if (!active) return;
        setMetadata({ info });
        if (info.updatesEnabled) {
          try {
            const view = await invoke<UpdateState>("update_status");
            if (active) setUpdate(view);
          } catch (error) {
            if (active) setUpdate({ stage: "error", detail: String(error), retry: "check" });
          }
        }
      },
      error => { if (active) setMetadata({ error: String(error) }); },
    );
    return () => { active = false; };
  }, [attempt]);

  const { info, error } = metadata;
  const release = "release" in update ? update.release : undefined;

  async function run(action: Retry | "install" | "cancel_preparation") {
    if (!info?.updatesEnabled || sending.current || (action !== "check" && release?.id === undefined)) return;
    sending.current = true;
    let acceptProgress = true;
    const progress = action === "download"
      ? new Channel<UpdateState>(view => { if (acceptProgress) setUpdate(view); }) : undefined;
    if (action === "check") setUpdate({ stage: "checking" });
    if (action === "download" && release) setUpdate({ stage: "downloading", release, received: 0 });
    if (action === "prepare" && release) setUpdate({ stage: "preparing", release });
    if (action === "install" && release) setUpdate({ stage: "installing", release });
    try {
      const result = await invoke<UpdateState>(`update_${action}`, { id: release?.id, progress });
      acceptProgress = false;
      setUpdate(result);
      if (result.stage === "current") notify("success", "La versión instalada está al día.");
      if (action === "download" && result.stage === "ready") notify("success", "Paquete descargado y verificado.");
      if (result.stage === "error") notify("error", "Revisa el detalle en Configuración.");
    } catch (reason) {
      acceptProgress = false;
      setUpdate(action === "cancel_preparation" && release ? { stage: "prepared", release }
        : { stage: "error", detail: String(reason), release,
          retry: action === "install" || action === "cancel_preparation" ? "prepare" : action });
      notify("error", "No se pudo completar la operación.");
    } finally {
      sending.current = false;
    }
  }

  return <main className="cw-ui h-full min-h-0 min-w-0 overflow-auto bg-cw-surface-canvas px-4 py-5 min-[640px]:px-6"
    aria-labelledby="settings-title">
    <div className="mx-auto grid max-w-5xl gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 id="settings-title" ref={title} tabIndex={-1} className="text-cw-page">Configuración</h1>
        <Button icon={ArrowLeft} size="compact" variant="ghost" onClick={back}>Volver al espacio de trabajo</Button>
      </header>
      {error ? <InlineAlert title="No se pudo consultar la información de la aplicación" tone="danger" urgent>
        <p className="[overflow-wrap:anywhere]">{error}</p>
        <Button size="compact" variant="outline" className="mt-2" onClick={() => {
          setMetadata({});
          setAttempt(value => value + 1);
        }}>Reintentar</Button>
      </InlineAlert> : !info && <LoadingIndicator label="Consultando información de la aplicación…" />}
      <div className="grid gap-4 min-[1040px]:grid-cols-2">
        <div className="grid content-start gap-2">
          <UpdatePanel version={info?.version} state={update}
            check={info?.updatesEnabled ? () => void run("check") : undefined}
            download={() => void run("download")} install={() => void run("prepare")}
            confirm={() => void run("install")} cancelPreparation={() => void run("cancel_preparation")}
            retry={update.stage === "error" ? () => void run(update.retry ?? "check") : undefined} />
          {info?.updateCompleted && <FeedbackMessage tone="success">Versión {info.updateCompleted} abierta y datos administrativos verificados.</FeedbackMessage>}
        </div>
        <section className={panel} aria-labelledby="settings-data">
          <h2 id="settings-data" className="text-cw-subheading font-cw-semibold">Datos y respaldo</h2>
          {info && <dl className="grid gap-2">
            <Field label="Entorno">{environments[info.environment]}</Field>
            <Field label="Esquema SQLite">{info.schemaVersion}</Field>
            <Field label="Carpeta de datos administrativos">{info.dataDirectory}</Field>
          </dl>}
          <p className="text-cw-text-secondary">La guía de instalación del repositorio describe cómo crear y verificar una instantánea SQLite coherente. La instantánea incluye registros administrativos. Los materiales creativos se respaldan por separado.</p>
          {info?.environment === "laboratory" && <p className="text-cw-text-secondary">La recuperación de un respaldo de laboratorio está disponible durante la inicialización de un perfil nuevo.</p>}
        </section>
      </div>
      <section className={panel} aria-labelledby="settings-about">
        <h2 id="settings-about" className="text-cw-subheading font-cw-semibold">Acerca de</h2>
        <BrandLogo />
        <dl className="grid gap-2 min-[640px]:grid-cols-2">
          {info && <Field label="Versión">{info.version}</Field>}
          <Field label="Autoría">Colaboradores de Creative Workspace</Field>
          <Field label="Licencia">MIT</Field>
          <Field label="Repositorio oficial">github.com/Sandre-GM/creative-workspace · Privado</Field>
        </dl>
      </section>
    </div>
  </main>;
}
