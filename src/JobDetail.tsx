import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ClipboardCheck, ExternalLink, Folder, Package, Plus } from "lucide-react";

import {
  productionLabels,
  retentionLabels,
  folderLabel,
  type Job,
} from "./JobState";
import { deliveryCycleLabel } from "./jobContext";
import { CleanupDecision, CleanupFolder, CleanupHistory, cleanupLabel, folderStatus, type CleanupAssessment, type StartCleanup } from "./CleanupReview";
import { formatSize } from "./presentation";
import { DeliveryLink, FolderActions, useOpenDelivery, type DeliveryReference } from "./JobAccess";
import { scanStage, type StorageScan } from "./useStorageScan";
import { Button } from "./ui/Button";
import { InlineAlert, LoadingIndicator, StatusIndicator } from "./ui/Feedback";
import { FormField, Select, TextArea, TextInput } from "./ui/FormField";
import { Icon } from "./ui/Icon";
import { Modal } from "./ui/Modal";
import { useToast } from "./ui/Toast";

type Policy = {
  finished: boolean;
  keep_local: boolean;
  protected: boolean;
  review_cleanup: boolean;
};
type Revision = {
  id: number;
  title: string;
  created: string;
  folder: string | null;
  scope: number | null;
  accessible: boolean;
  availability?: string | null;
};
type Delivery = DeliveryReference & {
  date: string;
  medium: string;
  notes: string;
  verified_at: string | null;
  verification: string | null;
};
type Detail = {
  policy: Policy;
  original: string | null;
  accessible: boolean;
  revisions: Revision[];
  deliveries: Delivery[];
};

function JobFiles({ client, record, storageScan, renderFolder, policy, startCleanup, rows, error, reload, reviewPending, onDecision }: {
  client: number;
  record: Job;
  storageScan: StorageScan;
  renderFolder: (inventory: CleanupAssessment | undefined) => ReactNode;
  policy: ReactNode;
  startCleanup: StartCleanup;
  rows: CleanupAssessment[] | null;
  error: string;
  reload: () => void;
  reviewPending: boolean;
  onDecision: () => void;
}) {
  const launcher = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [stale, setStale] = useState(false);
  const [outdatedEvidence, setOutdatedEvidence] = useState<number | null>(null);
  const observation = storageScan.observations[client] ?? 0;
  const original = rows?.find(row => row.claims.some(claim => claim.job === record.id && claim.revision === null));
  const activeScan = storageScan.active;
  const clientScanning = activeScan?.client === client;
  const scanningHere = clientScanning && activeScan.source === record.id;
  const scanResult = storageScan.result?.client === client && storageScan.result.source === record.id
    ? storageScan.result : null;
  const needsAnalysis = rows !== null && (outdatedEvidence === observation || rows.length === 0 || rows.some(row =>
    !row.cleaned_at && ((row.eligible && !row.has_evidence) || row.measured === null || row.state === "Parcial" ||
    row.reason === "Repetir el análisis después de verificar la entrega.")));
  const folderName = (row: CleanupAssessment) => row.claims.filter(claim => claim.job === record.id)
    .map(claim => claim.revision === null ? "Carpeta original" : `Revisión #${claim.revision}`).join(" · ");
  return (
    <div className="grid gap-3">
      {renderFolder(original)}
      <section className="jobDetailPanel grid min-w-0 gap-2">
        <h2 className="text-cw-heading">Conservación y limpieza</h2>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {policy}
          <Button ref={launcher} variant="outline" size="compact" aria-expanded={open} onClick={() => {
            if (!open && error) reload();
            setOpen(!open);
          }}>Revisar archivos</Button>
        </div>
        {error && <p role="alert" className="text-cw-status-danger">{error}</p>}
        {!error && rows === null && <p role="status" className="text-cw-caption">Cargando evaluación…</p>}
        {rows?.length === 0 && <p className="text-cw-text-secondary">Sin medición de una carpeta vinculada.</p>}
        {rows?.map(row => (
          <div key={row.id} className="grid gap-1 border-t border-cw-border-divider pt-2">
            {rows.length > 1 && <p className="text-cw-caption text-cw-text-secondary">{folderName(row)}</p>}
            <StatusIndicator tone={row.eligible || row.cleaned_at ? "success" : "warning"}>
              {row.eligible || row.cleaned_at || row.can_authorize ? cleanupLabel(row) : "Limpieza bloqueada"}
            </StatusIndicator>
            {(!row.eligible && !row.cleaned_at || row.authorization_active) && <p className="text-cw-caption text-cw-text-secondary">{row.reason}</p>}
          </div>
        ))}
        {open && (
          <>
            {stale && <p role="status">Revisa la evaluación actualizada antes de comprobar una carpeta.</p>}
            {(needsAnalysis || scanningHere || (scanResult && scanResult.status !== "completed")) && (
              <>
                {needsAnalysis && <p>El análisis abarca todo el inventario del cliente.</p>}
                <div className="flex flex-wrap gap-2">
                  {needsAnalysis && (
                    <Button variant="outline" size="compact" disabled={activeScan !== null}
                      onClick={() => void storageScan.start(client, record.id)}>Analizar carpetas del cliente</Button>
                  )}
                  {scanningHere && (
                    <Button variant="outline" size="compact" disabled={activeScan.cancelling}
                      onClick={() => storageScan.cancel(client, record.id)}>Cancelar análisis</Button>
                  )}
                </div>
                <p role="status">
                  {scanningHere
                    ? activeScan.cancelling ? scanStage(activeScan) : `Analizando · ${scanStage(activeScan)}`
                    : activeScan ? "Hay otro análisis en curso."
                      : scanResult?.status === "cancelled" || scanResult?.status === "warning" ? scanResult.message : null}
                </p>
                {scanningHere && activeScan.cancelError && <p role="alert">{activeScan.cancelError}</p>}
                {scanResult?.status === "error" && <p role="alert">{scanResult.message}</p>}
              </>
            )}
            {rows?.map(row => (
              <article key={row.id} className="flex min-w-0 flex-wrap items-start gap-2">
                <details className="min-w-0 flex-1 basis-52">
                  <summary className="cursor-pointer text-cw-caption text-cw-brand-text">
                    Diagnóstico de carpeta{rows.length > 1 ? ` · ${folderName(row)}` : ""}
                  </summary>
                  <div className="mt-1"><CleanupFolder row={{ ...row, absolute: "" }} job={record.id} /></div>
                </details>
                <CleanupDecision client={client} row={row} disabled={clientScanning || reviewPending} onDone={onDecision} />
                {!row.cleaned_at && <Button variant="outline" size="compact" className="justify-self-start"
                  disabled={clientScanning || reviewPending} onClick={() => startCleanup({
                    job: record.id, rows: [row], returnFocus: launcher, onClose: (outdated, _abandoned, needsAnalysis) => {
                      setStale(outdated.length > 0);
                      if (needsAnalysis) setOutdatedEvidence(observation);
                      reload();
                    },
                  })}>Revisar carpeta</Button>}
                <div className="basis-full text-cw-caption"><CleanupHistory events={row.history} /></div>
              </article>
            ))}
          </>
        )}
      </section>
    </div>
  );
}

function localDay() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

export function JobDetail({
  client,
  record,
  source,
  openSource,
  refresh,
  storageScan,
  startCleanup,
  inventoryVersion,
  onPolicyChanged,
  reviewPending,
  scopesPanel,
}: {
  client: number;
  record: Job;
  source?: Job;
  openSource: (id: number) => void;
  refresh: () => Promise<void>;
  storageScan: StorageScan;
  startCleanup: StartCleanup;
  inventoryVersion: number;
  onPolicyChanged: () => void;
  reviewPending: boolean;
  scopesPanel?: ReactNode;
}) {
  const job = record.id;
  const removed = record.lifecycle === "removed";
  const [tab, setTab] = useState<"Entregas" | "Archivos">("Entregas");
  const clientScanning = storageScan.active?.client === client;
  const [registering, setRegistering] = useState(false);
  const [showRevisions, setShowRevisions] = useState(false);
  const notify = useToast();
  const openDelivery = useOpenDelivery();
  const [checking, setChecking] = useState(false);
  const [measurement, setMeasurement] = useState<{ bytes: number; files: number; skipped: number; at: string } | null>(null);

  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(localDay);
  const [medium, setMedium] = useState("Entrega directa");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [revision, setRevision] = useState("");
  const [token, setToken] = useState(() => crypto.randomUUID());
  const [confirm, setConfirm] = useState<number | null>(null);
  const [evidence, setEvidence] = useState("");
  const [dialogError, setDialogError] = useState("");
  const sending = useRef(false);
  const registerButton = useRef<HTMLButtonElement>(null);
  const verifyReturn = useRef<HTMLElement>(null);
  const verifyHeading = useRef<HTMLElement | null>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const evidenceInput = useRef<HTMLTextAreaElement>(null);
  const registerForm = useId();
  const verifyForm = useId();
  const mounted = useRef(false);
  const detailSequence = useRef(0);
  async function load() {
    if (!mounted.current) return;
    const sequence = ++detailSequence.current;
    try {
      const result = await invoke<Detail>("job_detail", { client, job });
      if (sequence === detailSequence.current) setData(result);
    } catch (e) {
      if (sequence === detailSequence.current) throw e;
    }
  }
  useEffect(() => {
    if (removed) return;
    mounted.current = true;
    async function open() {
      setChecking(true);
      try {
        if (!clientScanning) {
          await invoke("check_folder", { client, job }).catch(reason => {
            if (mounted.current) setError(String(reason));
          });
        }
        if (mounted.current) await Promise.all([load(), refresh()]);
      } catch (e) {
        if (mounted.current) setError(String(e));
      } finally {
        if (mounted.current) setChecking(false);
      }
    }
    void open();
    return () => {
      mounted.current = false;
      detailSequence.current++;
    };
  }, [client, job, removed]);
  const observation = storageScan.observations[client] ?? 0;
  const [assessment, setAssessment] = useState<{ observation: number; rows: CleanupAssessment[] } | null>(null);
  const [assessmentError, setAssessmentError] = useState("");
  const [assessmentVersion, setAssessmentVersion] = useState(0);
  const rows = assessment?.observation === observation ? assessment.rows : null;
  useEffect(() => {
    let active = true;
    setAssessment(null);
    setAssessmentError("");
    invoke<CleanupAssessment[]>("storage_assessment", { client, job: record.id })
      .then(rows => { if (active) setAssessment({ observation, rows }); })
      .catch(e => { if (active) setAssessmentError(String(e)); });
    return () => { active = false; };
  }, [client, record.id, record.folder, record.current_revision, record.close_rule,
    record.delivery, record.unverified, record.production, record.retention, record.lifecycle,
    assessmentVersion, observation, inventoryVersion]);
  useEffect(() => {
    if (observation > 0) void load().catch(reason => setError(String(reason)));
  }, [observation]);
  async function act(task?: () => Promise<unknown>, success = "", inDialog = false) {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    setError("");
    if (inDialog) setDialogError("");
    let completed = false;
    try {
      await task?.();
      completed = true;
      await Promise.all([load(), refresh()]);
      if (success) notify("success", success);
    } catch (e) {
      (inDialog && !completed ? setDialogError : setError)(String(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
    return completed;
  }
  function command(name: string, args: Record<string, unknown> = {}) {
    return invoke(name, { client, job, ...args });
  }
  const latest = data?.deliveries.find((d) => d.url);
  const currentDeliveries = data?.deliveries.filter((d) => d.revision === record.current_revision) ?? [];
  const historicalDeliveries = data?.deliveries.filter((d) => d.revision !== record.current_revision) ?? [];
  const deliveryToVerify = data?.deliveries.find(delivery => delivery.id === confirm);
  const pendingHistory = historicalDeliveries.filter(delivery => !delivery.verified_at).length;
  const dialogDescription = record.name + " · #" + job;
  const [unavailableOriginal, setUnavailableOriginal] = useState<{ job: number; checked: string | null } | null>(null);
  const [unavailableRevisions, setUnavailableRevisions] = useState<Record<number, string>>({});
  const originalNeedsCheck = record.availability === "available" &&
    unavailableOriginal?.job === job && unavailableOriginal.checked === record.checked_at;
  const folderAvailable = Boolean(record.folder && record.availability === "available" && !originalNeedsCheck);
  function originalUnavailable() {
    setUnavailableOriginal({ job, checked: record.checked_at });
  }
  function revisionSnapshot(item: Revision) {
    return `${item.folder}:${observation}:${inventoryVersion}`;
  }
  function revisionNeedsCheck(item: Revision) {
    return (!item.folder && originalNeedsCheck) || unavailableRevisions[item.id] === revisionSnapshot(item);
  }
  function revisionUnavailable(item: Revision) {
    if (!item.folder) originalUnavailable();
    setUnavailableRevisions(previous => ({ ...previous, [item.id]: revisionSnapshot(item) }));
  }
  const currentRevision = data?.revisions[0];

  function renderDelivery(delivery: Delivery) {
    const requiredForClose = delivery.revision === record.current_revision && record.close_rule === "verified";
    const revisionTitle = data?.revisions.find(item => item.id === delivery.revision)?.title;
    return (
      <article key={delivery.id} className="grid min-w-0 gap-2 border-t border-cw-border-divider pt-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 tabIndex={-1} className="text-cw-subheading">{delivery.medium} · Entrega #{delivery.id}</h3>
            <p className="text-cw-caption text-cw-text-secondary">
              {delivery.date} · {deliveryCycleLabel(delivery.revision, record.current_revision)}
              {revisionTitle && ` · ${revisionTitle}`}
            </p>
          </div>
          <div className="grid gap-1">
            <StatusIndicator tone={delivery.verified_at ? "success" : "warning"}>
              {delivery.verified_at ? "Verificada manualmente" : "Por verificar"}
            </StatusIndicator>
            <p className="text-cw-caption text-cw-text-secondary">
              {delivery.verified_at
                ? new Date(delivery.verified_at).toLocaleString("es-MX")
                : requiredForClose ? "Pendiente de verificación manual para el cierre"
                  : "Verificación manual disponible (opcional para el cierre)"}
            </p>
          </div>
        </div>
        {(delivery.url || !delivery.verified_at) && <div className="flex flex-wrap items-start justify-between gap-2">
          {delivery.url && (
            <div className="min-w-0 flex-[1_1_250px]">
              <DeliveryLink styled url={delivery.url} open={() => void openDelivery(client, job, delivery.id)} />
            </div>
          )}
          {!delivery.verified_at && (
            <Button icon={ClipboardCheck} variant={requiredForClose ? "primary" : "outline"} size="compact" className="ms-auto" disabled={clientScanning}
              onClick={event => {
                verifyReturn.current = event.currentTarget;
                verifyHeading.current = event.currentTarget.closest("article")?.querySelector("h3") ?? null;
                setDialogError("");
                setEvidence("");
                setConfirm(delivery.id);
              }}>Verificar entrega</Button>
          )}
        </div>}
        {(delivery.notes || delivery.verification) && (
          <details className="text-cw-caption">
            <summary className="cursor-pointer text-cw-brand-text">Observaciones</summary>
            {delivery.notes && <p className="mt-1 whitespace-pre-wrap">{delivery.notes}</p>}
            {delivery.verification && <p className="mt-1 whitespace-pre-wrap">Verificación · {delivery.verification}</p>}
          </details>
        )}
      </article>
    );
  }

  function update(field: string, value: string) {
    void act(async () => {
      await command("update_state", { field, value });
      if (field === "retention") onPolicyChanged();
    },
      field === "retention" ? "Política de conservación guardada." : "Cambio guardado.");
  }

  async function check() {
    if (sending.current) return;
    setChecking(true);
    try {
      await act(async () => {
        await command("check_folder");
        onPolicyChanged();
      }, "Comprobación terminada.");
    } finally {
      setChecking(false);
    }
  }

  function openRegistration() {
    setDialogError("");
    setRevision(record.current_revision?.toString() ?? "");
    setRegistering(true);
  }

  function closeDialogs() {
    if (sending.current) return;
    setRegistering(false);
    setConfirm(null);
    setDialogError("");
  }

  function renderFolder(inventory: CleanupAssessment | undefined) {
    const latestInventory = inventory && (!record.checked_at || Date.parse(inventory.checked) > Date.parse(record.checked_at))
      ? inventory : undefined;
    const checkedAt = latestInventory?.checked ?? record.checked_at;
    const available = folderAvailable;
    const scanned = inventory?.measured && inventory.bytes !== null && inventory.files !== null
      ? { at: inventory.measured, bytes: inventory.bytes, files: inventory.files, skipped: inventory.skipped,
          historical: inventory.measured !== inventory.checked || inventory.state !== "Disponible" }
      : null;
    const measured = measurement && (!scanned || measurement.at > scanned.at)
      ? { ...measurement, historical: false }
      : scanned;
    const current = available && !measured?.historical ? measured : null;
    const previous = current ? null : measured;
    const sizeSummary = (sample: NonNullable<typeof measured>) =>
      `${sample.files} ${sample.files === 1 ? "archivo" : "archivos"}${sample.skipped > 0 ? ` · ${sample.skipped} omitidos` : ""}`;
    return (
      <section className="jobDetailPanel grid min-w-0 gap-2">
        <h2 className="flex items-center gap-2 text-cw-heading"><Icon icon={Folder} size={20} /> Carpeta de trabajo</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {current && <strong className="text-cw-heading">{formatSize(current.bytes)}</strong>}
              <p role="status">
                <StatusIndicator tone={checking ? "progress" : originalNeedsCheck ? "warning"
                  : record.availability === "cleaned" || available ? "success"
                    : latestInventory ? folderStatus(latestInventory.state) : record.folder ? "warning" : "neutral"}>
                  {checking ? "Comprobando carpeta…" : originalNeedsCheck ? "Disponibilidad por comprobar" : folderLabel(record)}
                </StatusIndicator>
              </p>
              {current && <span className="text-cw-caption text-cw-text-secondary">
                {sizeSummary(current)}
              </span>}
            </div>
            <p className="text-cw-caption text-cw-text-secondary">
              {checkedAt ? `Última comprobación · ${new Date(checkedAt).toLocaleString("es-MX")}` : "Sin comprobación registrada"}
            </p>
            <p className="text-cw-caption text-cw-text-secondary">
              {current ? `Última medición · ${new Date(current.at).toLocaleString("es-MX")}` : "Sin medición vigente"}
            </p>
          </div>
          {available && (
            <FolderActions client={client} target={{ kind: "job", job }} observation={checkedAt} onUnavailable={originalUnavailable} />
          )}
        </div>
        {previous && (
          <details className="text-cw-caption">
            <summary className="cursor-pointer text-cw-brand-text">Medición histórica</summary>
            <p className="mt-1">{formatSize(previous.bytes)} · {sizeSummary(previous)}</p>
            <p className="text-cw-text-secondary">Fecha de medición · {new Date(previous.at).toLocaleString("es-MX")}</p>
          </details>
        )}
        <details className="text-cw-body">
          <summary className="cursor-pointer text-cw-brand-text">Acciones de carpeta</summary>
          <p className="mt-1 text-cw-caption text-cw-text-secondary">{data?.original ?? "Sin ruta registrada"}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="outline" size="compact" disabled={checking || clientScanning} onClick={() => void check()}>
              {record.availability === "unknown" ? "Reintentar comprobación" : "Comprobar carpeta"}
            </Button>
            {available && (
              <Button variant="outline" size="compact" disabled={clientScanning} onClick={() => void act(async () => {
                const size = await invoke<{ bytes: number; files: number; skipped: number }>("scan_job", { client, job });
                setMeasurement({ ...size, at: new Date().toISOString() });
              })}>Medir tamaño</Button>
            )}
          </div>
        </details>
      </section>
    );
  }

  return (
    <section className="grid min-w-0 gap-3">
      {error && (
        <div className="grid gap-2">
          <InlineAlert tone="danger" title={error} urgent />
          <div><Button variant="outline" size="compact" disabled={busy} onClick={() => void act()}>Recargar ficha</Button></div>
        </div>
      )}
      {((data && !removed) || scopesPanel) && (
          <div className={`grid items-start gap-3 ${data && !removed && scopesPanel ? "min-[1050px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : ""}`}>
            {data && !removed && <fieldset disabled={busy} className="jobDetailPanel grid min-w-0 gap-3">
              <div className="flex flex-wrap items-end gap-2">
                <FormField label="Estado de producción">
                  {binding => <Select {...binding} disabled={clientScanning} value={record.production} onChange={event => update("production", event.target.value)}>
                    {Object.entries(productionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </Select>}
                </FormField>
                {rows?.filter(row => row.can_authorize).map(row => (
                  <CleanupDecision key={row.id} client={client} row={row}
                    disabled={clientScanning || reviewPending}
                    onDone={() => { onPolicyChanged(); void act(); }} />
                ))}
                {folderAvailable && (
                  <FolderActions client={client} target={{ kind: "job", job }} observation={record.checked_at}
                    size="standard" label="Abrir carpeta local" onUnavailable={originalUnavailable} />
                )}
                {originalNeedsCheck && <StatusIndicator tone="warning">Disponibilidad local por comprobar</StatusIndicator>}
                {currentRevision?.folder && currentRevision.accessible && !revisionNeedsCheck(currentRevision) && (
                  <FolderActions client={client} target={{ kind: "revision", job, id: currentRevision.id }}
                    observation={revisionSnapshot(currentRevision)} onUnavailable={() => revisionUnavailable(currentRevision)}
                    size="standard" variant="outline" label="Abrir carpeta de revisión vigente" />
                )}
              </div>
              {latest && (
                <div>
                  <Button icon={ExternalLink} variant="ghost" size="compact"
                    onClick={() => void openDelivery(client, job, latest.id)}>
                    Abrir enlace · entrega #{latest.id} · {deliveryCycleLabel(latest.revision, record.current_revision)}
                  </Button>
                </div>
              )}
              {source && (
                <section className="grid gap-1 border-t border-cw-border-divider pt-2">
                  <h2 className="text-cw-button">Trabajo relacionado</h2>
                  <p className="text-cw-caption text-cw-text-secondary">
                    {record.relation_kind === "adjustment" ? "Ajuste de" : "Basado en"}{" "}
                    <button type="button" className="jobtitle cursor-pointer" onClick={() => openSource(source.id)}>
                      {source.name} · #{source.id}
                    </button>
                    {" · "}{source.day} · {productionLabels[source.production]}
                  </p>
                  {source.link_id && <div>
                    <Button variant="outline" size="compact"
                      onClick={() => void openDelivery(client, source.id, source.link_id!)}>Abrir último enlace registrado del origen</Button>
                  </div>}
                </section>
              )}
            </fieldset>}
            {scopesPanel}
          </div>
      )}
      {!removed && (data ? (
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <div role="group" aria-label="Secciones del encargo" className="flex w-fit flex-wrap gap-1 rounded-cw-full border border-cw-border-subtle bg-cw-surface-primary p-1">
            {(["Entregas", "Archivos"] as const).map(section => (
              <Button key={section} icon={section === "Entregas" ? Package : Folder}
                variant="ghost" size="compact" aria-pressed={tab === section} className="aria-pressed:bg-cw-surface-selected"
                onClick={() => setTab(section)}>
                {section}{section === "Entregas" && ` · ${data.deliveries.length}`}
              </Button>
            ))}
          </div>
          {tab === "Archivos" ? (
            <JobFiles client={client} record={record} storageScan={storageScan} renderFolder={renderFolder}
              onDecision={() => { onPolicyChanged(); void act(); }}
              startCleanup={startCleanup} rows={rows} error={assessmentError}
              reload={() => setAssessmentVersion(previous => previous + 1)} reviewPending={reviewPending} policy={
              <>
                <label className="flex min-w-0 flex-wrap items-center gap-2 text-cw-label">
                  Conservación
                  <Select className="w-auto! max-w-full" disabled={clientScanning} value={record.retention} onChange={event => update("retention", event.target.value)}>
                    {Object.entries(retentionLabels)
                      .filter(([value]) => ["keep", "protect", "review", record.retention].includes(value))
                      .map(([value, label]) => <option key={value} value={value} disabled={value === "conflict" || value === "unspecified"}>
                        {value === "review" ? "Considerar para limpieza" : label}
                      </option>)}
                  </Select>
                </label>
                {record.retention === "conflict" && (
                  <p role="status">Opciones anteriores: {[
                    data.policy.keep_local && "conservar", data.policy.protected && "proteger", data.policy.review_cleanup && "revisar",
                  ].filter(Boolean).join(", ")}. Elige la decisión que debe aplicarse.</p>
                )}
              </>
            } />
          ) : (
            <>
              <section className="jobDetailPanel grid min-w-0 gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-cw-heading">Entregas del ciclo vigente</h2>
                  <Button ref={registerButton} icon={Plus} variant="primary" aria-haspopup="dialog" disabled={clientScanning}
                    onClick={openRegistration}>Registrar entrega</Button>
                </div>
                {currentDeliveries.length ? currentDeliveries.map(renderDelivery) : (
                  <p className="text-cw-text-secondary">
                    {historicalDeliveries.length ? "Aún no hay entregas en el ciclo vigente." : "Aún no hay entregas."}
                  </p>
                )}
              </section>
              {historicalDeliveries.length > 0 && (
                <details className="historicalDeliveries jobDetailPanel">
                  <summary className="cursor-pointer text-cw-label">
                    Entregas históricas · {historicalDeliveries.length}
                    {pendingHistory > 0 && <span className="ms-2 text-cw-caption text-cw-status-warning">{pendingHistory} por verificar</span>}
                  </summary>
                  <div className="grid gap-3">{historicalDeliveries.map(renderDelivery)}</div>
                </details>
              )}
              {data.revisions.length > 0 && (
                <section className="jobDetailPanel grid min-w-0 gap-2">
                  <div><Button variant="ghost" size="compact" aria-expanded={showRevisions}
                    onClick={() => setShowRevisions(!showRevisions)}>Historial de revisiones · {data.revisions.length}</Button></div>
                  {showRevisions && data.revisions.map(item => (
                    <article key={item.id} className="grid gap-2 rounded-cw-md border border-cw-border-subtle p-3">
                      <p><strong>{item.title}</strong> · #{item.id}{item.scope ? " · Scope #" + item.scope : ""}
                        {" · "}{new Date(item.created).toLocaleDateString("es-MX")}</p>
                      <p className="text-cw-text-secondary">{item.folder ?? "Usa la ruta original cuando está disponible."}</p>
                      {item.folder && (!item.accessible || revisionNeedsCheck(item)) && <p>{item.availability === "cleaned"
                        ? "Archivos locales limpiados" : "No hay copia local accesible en la ruta de esta revisión."}</p>}
                      <div className="flex flex-wrap gap-2">
                        {!item.folder && <Button variant="outline" size="compact" disabled={clientScanning}
                          onClick={() => void act(() => command("link_revision_folder", { id: item.id }))}>Vincular carpeta existente</Button>}
                        {item.accessible && !revisionNeedsCheck(item) && <FolderActions client={client} target={{ kind: "revision", job, id: item.id }}
                          observation={revisionSnapshot(item)} onUnavailable={() => revisionUnavailable(item)}
                          variant="outline" label="Abrir carpeta de revisión" />}
                      </div>
                    </article>
                  ))}
                </section>
              )}
            </>
          )}
        </fieldset>
      ) : (
        !error && <LoadingIndicator label="Cargando ficha…" />
      ))}
      <Modal open={registering && data !== null} title="Registrar entrega" description={dialogDescription}
        size="standard" canClose={!busy} initialFocus={dateInput} returnFocus={registerButton} onRequestClose={closeDialogs}
        footer={
          <>
            <Button variant="outline" disabled={busy} onClick={closeDialogs}>Cancelar</Button>
            <Button type="submit" form={registerForm} variant="primary" loading={busy} disabled={clientScanning}>Guardar entrega</Button>
          </>
        }>
        {registering && data && (
          <form id={registerForm} onSubmit={async event => {
            event.preventDefault();
            const saved = await act(async () => {
              await command("record_delivery", {
                input: { revision: revision ? Number(revision) : null, date, medium, url: url.trim() || null, notes, token },
              });
              setToken(crypto.randomUUID());
              setDate(localDay());
              setNotes("");
              setUrl("");
            }, "Entrega registrada.", true);
            if (saved) setRegistering(false);
          }}>
            <fieldset disabled={busy} className="grid gap-3">
              {data.revisions.length > 0 && (
                <FormField label="Trabajo entregado">
                  {binding => <Select {...binding} value={revision} onChange={event => setRevision(event.target.value)}>
                    <option value="">Encargo original</option>
                    {data.revisions.map(item => <option key={item.id} value={item.id}>{item.title} · #{item.id}</option>)}
                  </Select>}
                </FormField>
              )}
              <div className="grid gap-3 min-[500px]:grid-cols-2">
                <FormField label="Fecha de entrega" required>
                  {binding => <TextInput {...binding} ref={dateInput} type="date" max={localDay()} value={date}
                    onChange={event => setDate(event.target.value)} />}
                </FormField>
                <FormField label="Medio de entrega">
                  {binding => <Select {...binding} value={medium} onChange={event => setMedium(event.target.value)}>
                    {["Entrega directa", "Dropbox", "Google Drive", "Correo", "Otro"].map(value => <option key={value}>{value}</option>)}
                  </Select>}
                </FormField>
              </div>
              <FormField label="Enlace HTTPS (opcional)">
                {binding => <TextInput {...binding} type="url" value={url} maxLength={8192} onChange={event => setUrl(event.target.value)} />}
              </FormField>
              <FormField label="Observaciones (opcional)">
                {binding => <TextArea {...binding} maxLength={4000} rows={4} value={notes} onChange={event => setNotes(event.target.value)} />}
              </FormField>
              {dialogError && <InlineAlert tone="danger" title={dialogError} urgent />}
            </fieldset>
          </form>
        )}
      </Modal>
      <Modal open={Boolean(deliveryToVerify)} title="Verificar entrega"
        description={deliveryToVerify ? `${dialogDescription} · Entrega #${deliveryToVerify.id} · ${deliveryToVerify.medium}` : undefined}
        size="compact" canClose={!busy} initialFocus={evidenceInput} returnFocus={verifyReturn} onRequestClose={closeDialogs}
        footer={
          <>
            <Button variant="outline" disabled={busy} onClick={closeDialogs}>Cancelar</Button>
            <Button type="submit" form={verifyForm} variant="primary" loading={busy} disabled={clientScanning}>Confirmar verificación</Button>
          </>
        }>
        {deliveryToVerify && (
          <form id={verifyForm} onSubmit={async event => {
            event.preventDefault();
            const saved = await act(async () => {
              await command("verify_delivery", { id: deliveryToVerify.id, note: evidence });
              verifyReturn.current = verifyHeading.current;
              setEvidence("");
            }, "Entrega verificada manualmente.", true);
            if (saved) setConfirm(null);
          }}>
            <fieldset disabled={busy} className="grid gap-3">
              <p>Confirma que los materiales acordados están disponibles en el destino de esta entrega.</p>
              <FormField label="Materiales comprobados (opcional)">
                {binding => <TextArea {...binding} ref={evidenceInput} maxLength={2000} rows={4} value={evidence}
                  onChange={event => setEvidence(event.target.value)} />}
              </FormField>
              {dialogError && <InlineAlert tone="danger" title={dialogError} urgent />}
            </fieldset>
          </form>
        )}
      </Modal>
    </section>
  );
}
