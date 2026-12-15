import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronRight, RefreshCw, Search } from "lucide-react";
import { FolderActions, useOpenDelivery } from "./JobAccess";
import { SupervisedLab } from "./SupervisedLab";
import { formatSize } from "./presentation";
import { scanCount, scanStage, type StorageScan } from "./useStorageScan";
import { useToast } from "./ui/Toast";
import { candidateSize, CleanupDecision, CleanupFolder, CleanupHistory, cleanupLabel, folderStatus, logicalSize,
  sameCleanupSelection, type CleanupEvent, type CleanupRow, type StartCleanup } from "./CleanupReview";
import { retentionLabels, type Job } from "./JobState";
import { Button } from "./ui/Button";
import { Checkbox, FormField, Select, TextInput } from "./ui/FormField";
import { InlineAlert, StatusIndicator } from "./ui/Feedback";
import { Icon } from "./ui/Icon";
import { SegmentedControl } from "./ui/SegmentedControl";
type Summary = {
  total: number | null;
  sent: number;
  warning: string;
  history: CleanupEvent[];
};
const selectionLimit = 100;
const sectionStyle = "min-w-0 rounded-cw-lg border border-cw-border-subtle bg-cw-surface-primary";
const disclosure = "cursor-pointer rounded-cw-xs text-cw-label text-cw-brand-text";
const surfaces = [{ value: "inventory", label: "Inventario" }, { value: "cleanup", label: "Limpieza" }] as const;
const folderCount = (count: number) => `${count} ${count === 1 ? "carpeta" : "carpetas"}`;
const originKey = (day: string | null) =>
  day ? day.slice(6) + day.slice(0, 2) + day.slice(3, 5) : "";
function Subfolders({
  client,
  id,
  parts = [],
}: {
  client: number;
  id: number;
  parts?: string[];
}) {
  const [items, setItems] = useState<string[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function expand() {
    if (busy || items) return;
    setBusy(true);
    setError("");
    try {
      setItems(
        await invoke<string[]>("storage_children", { client, id, parts }),
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void expand();
      }}
    >
      <summary className={disclosure}>{parts[parts.length - 1] ?? "Ver subcarpetas"}</summary>
      {busy && <small>Leyendo…</small>}
      {error && <small role="alert">{error}</small>}
      {items?.length === 0 && <small>Sin subcarpetas.</small>}
      <ul className="ps-3">
        {items?.map((name) => (
          <li key={name}>
            <Subfolders client={client} id={id} parts={[...parts, name]} />
          </li>
        ))}
      </ul>
    </details>
  );
}
export function Storage({
  client,
  active,
  openJob,
  storageScan,
  laboratory,
  startCleanup, inventoryVersion, onPolicyChanged, reviewPending,
}: {
  client: number;
  active: boolean;
  openJob: (id: number) => void;
  storageScan: StorageScan;
  laboratory: boolean;
  startCleanup: StartCleanup;
  inventoryVersion: number;
  onPolicyChanged: () => void;
  reviewPending: boolean;
}) {
  const [rows, setRows] = useState<CleanupRow[]>([]),
    [selected, select] = useState<CleanupRow[]>([]),
    [working, setBusy] = useState(false);
  const notify = useToast();
  const openDelivery = useOpenDelivery();
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("size"),
    [modes, setModes] = useState({ inventory: "all", cleanup: "eligible" }),
    [limit, setLimit] = useState(40);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [surface, setSurface] = useState<"inventory" | "cleanup">("inventory");
  const mode = modes[surface];
  const [invalidated, setInvalidated] = useState<readonly number[]>([]);
  const observation = storageScan.observations[client] ?? 0;
  const [loadedObservation, setLoadedObservation] = useState(observation);
  const inventoryOutdated = observation !== loadedObservation;
  const activeScan = storageScan.active;
  const clientScanning = activeScan?.client === client;
  const progressCount = clientScanning ? scanCount(activeScan) : null;
  const scanningHere = clientScanning && activeScan.source === "storage";
  const busy = working || clientScanning;
  const scanResult = storageScan.result?.client === client && storageScan.result.source === "storage"
    ? storageScan.result : null;
  const loadSummary = () => invoke<Summary>("storage_summary", { client });
  useEffect(() => {
    if (!active) return;
    let mounted = true;
    setBusy(true);
    Promise.all([invoke<CleanupRow[]>("storage_list", { client }), loadSummary()])
      .then(([r, summary]) => {
        if (mounted) {
          setRows(r);
          setSummary(summary);
          setLoadedObservation(observation);
        }
      })
      .catch((e) => {
        if (mounted) setError(String(e));
      })
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => { mounted = false; };
  }, [active, client, observation, inventoryVersion]);
  async function protect(r: CleanupRow) {
    setBusy(true);
    setError("");
    try {
      setRows(
        await invoke<CleanupRow[]>("storage_protect", {
          client,
          id: r.id,
          protected: !r.protected,
        }),
      );
      notify("success",
        r.protected
          ? "Protección del inventario retirada."
          : "Recurso protegido.",
      );
      onPolicyChanged();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function changeRetention(job: number, value: Job["retention"]) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await invoke("update_state", { client, job, field: "retention", value });
      notify("success", "Política de conservación guardada.");
      onPolicyChanged();
    } catch (reason) {
      failure(reason);
    } finally {
      setBusy(false);
    }
  }
  async function refreshEvaluation() {
    setBusy(true);
    setError("");
    try {
      const [current, latest] = await Promise.all([
        invoke<CleanupRow[]>("storage_list", { client }), loadSummary(),
      ]);
      setRows(current);
      setSummary(latest);
      setLoadedObservation(observation);
      return current;
    } catch (e) {
      failure(e);
      return null;
    } finally {
      setBusy(false);
    }
  }

  const rowsById = new Map(rows.map(row => [row.id, row]));
  const selectedIds = new Set(selected.map(row => row.id));
  const outdated = (row: CleanupRow) => inventoryOutdated ||
    invalidated.includes(row.id) || !sameCleanupSelection(row, rowsById.get(row.id));
  const selectionIsOutdated = selected.some(outdated);

  function includeFolders(folders: readonly CleanupRow[]) {
    const newIds = new Set(folders.filter(row => !selectedIds.has(row.id)).map(row => row.id));
    setInvalidated(previous => previous.filter(id => !newIds.has(id)));
    select(previous => {
      const next = new Map(previous.map(row => [row.id, row]));
      for (const row of folders) {
        if (next.size >= selectionLimit) break;
        if (!next.has(row.id)) next.set(row.id, row);
      }
      return [...next.values()];
    });
  }

  function removeFolder(id: number) {
    select(previous => previous.filter(row => row.id !== id));
    setInvalidated(previous => previous.filter(invalidatedId => invalidatedId !== id));
  }

  function clearSelection() {
    select([]);
    setInvalidated([]);
  }

  async function updateSelection() {
    const updated = await refreshEvaluation();
    if (!updated) return;
    const latestById = new Map(updated.map(row => [row.id, row]));
    const current = selected.flatMap(row => {
      const latest = latestById.get(row.id);
      return latest && !latest.cleaned_at ? [latest] : [];
    });
    select(current);
    setInvalidated([]);
    setMessage(current.length === selected.length
      ? "Selección actualizada. Revisa los dictámenes antes de continuar."
      : "Selección actualizada. Se quitaron las carpetas limpiadas o fuera del inventario.");
  }

  const pendingDecision = (row: CleanupRow) => !row.cleaned_at && row.claims.some(claim =>
    claim.retention === "unspecified" && claim.lifecycle !== "removed");
  const query = search.trim().toLocaleLowerCase();
  const visible = rows
    .filter(
      (r) =>
        (mode === "all" ||
          (mode === "eligible" && r.eligible) ||
          (mode === "missing" && r.state === "Ruta no encontrada") ||
          (mode === "cleaned" && !!r.cleaned_at) ||
          (mode === "authorization" && !!r.can_authorize) ||
          (mode === "undecided" && pendingDecision(r)) ||
          (mode === "blocked" && !r.eligible && !r.cleaned_at && !r.can_authorize && !pendingDecision(r))) &&
        [r.path, ...r.claims.map((c) => c.name)].some((s) =>
          s.toLocaleLowerCase().includes(query),
        ),
    )
    .sort((a, b) =>
      sort === "size"
        ? (b.bytes ?? -1) - (a.bytes ?? -1)
        : sort === "origin"
          ? originKey(b.origin).localeCompare(originKey(a.origin))
          : sort === "date"
            ? b.checked.localeCompare(a.checked)
            : a.state.localeCompare(b.state) || a.path.localeCompare(b.path),
    );
  const displayed = visible.slice(0, limit);
  const selectableCandidates = displayed.filter(row => row.eligible && !selectedIds.has(row.id));
  const atSelectionLimit = selected.length >= selectionLimit;
  const selectedSize = !selected.length ? "Ninguna carpeta seleccionada"
    : selectionIsOutdated ? "Selección desactualizada" : candidateSize(selected);
  function failure(e: unknown) {
    setError(String(e));
  }
  const candidateRows = rows.filter(row => row.eligible);
  const displayedIds = new Set(displayed.map(row => row.id));
  const hiddenOutdated = selected.filter(row => outdated(row) && !displayedIds.has(row.id));
  const lastMeasured = rows.reduce((last, row) => row.measured && row.measured > last ? row.measured : last, "");
  const lastScan = storageScan.completedAt[client];
  const groups = new Map<string | null, CleanupRow[]>();
  for (const row of displayed) {
    const group = surface === "inventory" ? row.origin : null;
    const others = groups.get(group) ?? [];
    others.push(row);
    groups.set(group, others);
  }

  function launchReview(folders: readonly CleanupRow[]) {
    startCleanup({
      rows: folders,
      onClose: (stale, abandoned, _needsAnalysis, finished = []) => {
        if (abandoned) clearSelection();
        else {
          if (finished.length) select(previous => previous.filter(row => !finished.includes(row.id)));
          if (stale.length || finished.length) setInvalidated(previous => [...new Set([
            ...previous.filter(id => !finished.includes(id)), ...stale.filter(id => selectedIds.has(id)),
          ])]);
        }
      },
    });
  }

  function renderRow(row: CleanupRow) {
    const selectedRow = selected.find(item => item.id === row.id);
    const stale = selectedRow && outdated(selectedRow);
    const cleanup = surface === "cleanup";
    const evaluation = pendingDecision(row) ? "Pendiente de decisión" : cleanupLabel(row);
    const name = row.path.split(/[\\/]/).at(-1);
    return (
      <article key={row.id} className={`inventoryRow grid min-w-0 gap-2 px-3 py-2 ${selectedRow && cleanup ? "bg-cw-surface-selected" : ""}`}>
        <div className={`grid min-w-0 gap-2 ${cleanup && !row.cleaned_at ? "grid-cols-[auto_minmax(0,1fr)]" : ""}`}>
          {cleanup && !row.cleaned_at && <Checkbox aria-label={`Incluir en la revisión: ${row.path}`} checked={Boolean(selectedRow)}
            disabled={reviewPending || clientScanning || (working && !selectedRow) || (!selectedRow && (inventoryOutdated || atSelectionLimit))}
            onChange={event => event.target.checked ? includeFolders([row]) : removeFolder(row.id)}>{null}</Checkbox>}
          <details className="group min-w-0">
            <summary className="storageRowSummary cursor-pointer rounded-cw-xs">
              <span className="flex min-w-0 items-start gap-2">
                <Icon icon={ChevronRight} size={16} className="mt-1 text-cw-brand-text group-open:rotate-90" />
                <span className="grid min-w-0">
                  <strong className="text-cw-button">{row.kind === "Fecha" && !cleanup ? "Carpeta de jornada" : name}</strong>
                  <span className="text-cw-caption text-cw-text-secondary">
                    {row.kind}{row.origin && cleanup && ` · ${row.origin}`}
                    {row.protected && " · Protección de inventario"}
                  </span>
                </span>
              </span>
              <b className="text-cw-label">{logicalSize(row.bytes)}{row.cleaned_at && " históricos"}</b>
              <StatusIndicator tone={cleanup && !row.cleaned_at ? row.eligible ? "success" : "warning" : folderStatus(row.state)}>
                {cleanup || row.cleaned_at ? evaluation : row.state}
              </StatusIndicator>
            </summary>
            <div className="mt-2 grid gap-2 border-t border-cw-border-divider pt-2">
              <CleanupFolder row={row} />
              {(row.cleaned_at ?? row.retired) && <p>Retirada registrada el {new Date(row.cleaned_at ?? row.retired!).toLocaleString("es-MX")}</p>}
              {row.state === "Ruta no encontrada" && <p>Ausencia detectada. Se conserva la ruta histórica.</p>}
              <div className="flex flex-wrap items-center gap-2">
                <CleanupDecision client={client} row={row} disabled={busy || inventoryOutdated || reviewPending} onDone={() => {
                  if (row.can_confirm_removal) removeFolder(row.id);
                  onPolicyChanged();
                }} />
                {cleanup ? !row.cleaned_at && (
                  <Button variant="outline" size="compact" disabled={busy || inventoryOutdated || reviewPending}
                    onClick={() => launchReview([row])}>Revisar carpeta</Button>
                ) : <>
                  {["Disponible", "Parcial", "Requiere revisión"].includes(row.state) &&
                    <FolderActions client={client} target={{ kind: "inventory", id: row.id }}
                      observation={row.checked} variant="outline" />}
                  <Button variant="ghost" size="compact" disabled={busy} onClick={() => void protect(row)}>
                    {row.protected ? "Quitar protección del inventario" : "Proteger carpeta y descendientes"}
                  </Button>
                </>}
              </div>
              {!cleanup && row.state === "Disponible" && <Subfolders key={row.checked} client={client} id={row.id} />}
              {row.claims.map((claim, index) => (
                <div key={`${claim.job}/${claim.revision}`} className="grid gap-1 border-t border-cw-border-divider pt-2">
                  <div className="flex flex-wrap items-center gap-x-3">
                    <button type="button" className="cursor-pointer rounded-cw-xs text-cw-label text-cw-brand-text hover:underline"
                      onClick={() => openJob(claim.job)}>{claim.name} · {claim.revision === null ? "Original" : `Revisión #${claim.revision}`}</button>
                    {(!cleanup || row.cleaned_at) && claim.link && (
                      <Button variant="ghost" size="compact" onClick={() => void openDelivery(client, claim.job, claim.link!)}>Abrir entrega histórica</Button>
                    )}
                  </div>
                  {claim.lifecycle !== "removed" && row.claims.findIndex(item => item.job === claim.job) === index && (
                    <label className="flex flex-wrap items-center gap-2 text-cw-label">
                      Conservación
                      <Select className="w-auto! max-w-full" disabled={busy} value={claim.retention}
                        onChange={event => void changeRetention(claim.job, event.target.value as Job["retention"])}>
                        {Object.entries(retentionLabels)
                          .filter(([value]) => ["keep", "protect", "review", claim.retention].includes(value))
                          .map(([value, label]) => (
                            <option key={value} value={value} disabled={value === "conflict" || value === "unspecified"}>{value === "review" && row.cleaned_at ? "Política de revisión" : label}</option>
                          ))}
                      </Select>
                    </label>
                  )}
                </div>
              ))}
            </div>
          </details>
        </div>
        {cleanup && !row.eligible && !row.cleaned_at && <p className="ps-8 text-cw-caption text-cw-text-secondary">{row.reason}</p>}
        {cleanup && stale && <p role="status" className="ps-8 text-cw-caption text-cw-status-warning">
          Selección desactualizada. {row.reason}
        </p>}
      </article>
    );
  }

  return (
    <>
      <section className="cw-ui grid min-w-0 gap-3 bg-transparent">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="storage-heading" tabIndex={-1} className="text-cw-page">Archivos</h2>
            <p className="text-cw-caption text-cw-text-secondary">
              {lastScan ? `Último análisis · ${new Date(lastScan).toLocaleString("es-MX")}`
                : lastMeasured ? `Última medición del inventario · ${new Date(lastMeasured).toLocaleString("es-MX")}` : "Sin análisis registrado"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon={RefreshCw} variant="primary" disabled={busy || activeScan !== null} onClick={() => {
              setError("");
              setMessage("");
              void storageScan.start(client, "storage");
            }}>{summary?.total == null ? "Analizar carpetas" : "Actualizar análisis"}</Button>
            {scanningHere && <Button variant="outline" disabled={activeScan.cancelling}
              onClick={() => storageScan.cancel(client, "storage")}>Cancelar análisis</Button>}
          </div>
        </header>
        <dl className="grid grid-cols-2 gap-2">
          <div className={`${sectionStyle} grid gap-1 p-3`}>
            <dt className="text-cw-caption text-cw-text-secondary">Tamaño lógico analizado</dt>
            <dd className="text-cw-section">{summary?.total == null ? "Sin medición" : formatSize(summary.total)}</dd>
          </div>
          <div className={`${sectionStyle} grid gap-1 p-3`}>
            <dt className="text-cw-caption text-cw-text-secondary">Tamaño lógico candidato</dt>
            <dd className="text-cw-section">{candidateSize(candidateRows)}</dd>
            <dd className="text-cw-caption text-cw-text-secondary">{folderCount(candidateRows.length)} con dictamen favorable</dd>
          </div>
        </dl>
        {clientScanning && (summary?.total != null || lastMeasured) &&
          <p className="text-cw-caption text-cw-text-secondary">Se muestran los resultados del análisis anterior.</p>}
        {summary?.warning && <InlineAlert tone="warning" title="Análisis con limitaciones">{summary.warning}
          {!!storageScan.omissions[client]?.length && <details>
            <summary className={disclosure}>Ver muestra de elementos omitidos</summary>
            <ul>{storageScan.omissions[client].map(([path, reason]) => <li className="[overflow-wrap:anywhere]" key={JSON.stringify([path, reason])}><bdi>{path || "Raíz del cliente"}</bdi> · {reason}</li>)}</ul>
            <p>Si una aplicación mantiene un archivo abierto, ciérrala y repite el análisis. Las ubicaciones especiales siguen protegidas.</p>
          </details>}</InlineAlert>}
        <p role="status" className="empty:hidden">
          {clientScanning ? `${scanStage(activeScan)}${progressCount ? ` · ${progressCount[0]} de ${progressCount[1]} carpetas` : ""}`
            : activeScan ? "Hay otro análisis en curso."
              : message || (scanResult?.status === "cancelled" ? scanResult.message : "")}
        </p>
        {(error || (scanningHere && activeScan.cancelError) || scanResult?.status === "error") && (
          <InlineAlert tone="danger" title={error || (scanningHere && activeScan.cancelError) || scanResult?.message || ""} urgent />
        )}
        <SegmentedControl label="Vistas de Archivos" options={surfaces} value={surface}
          onChange={next => { setSurface(next); setLimit(40); }} />
        <div className="storageFilters grid items-end gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <FormField label="Buscar carpeta o encargo">
            {binding => <div className="relative">
              <Icon icon={Search} size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-cw-text-secondary" />
              <TextInput {...binding} type="search" className="ps-9!" value={search} onChange={event => {
                setSearch(event.target.value);
                setLimit(40);
              }} />
            </div>}
          </FormField>
          <FormField label="Mostrar">
            {binding => <Select {...binding} value={mode} onChange={event => {
              const mode = event.target.value;
              setModes(previous => ({ ...previous, [surface]: mode }));
              setLimit(40);
            }}>
              <option value="all">{surface === "inventory" ? "Todo el inventario" : "Todas las evaluaciones"}</option>
              <option value="cleaned">Limpiadas</option>
              {surface === "inventory" ? <option value="missing">Rutas no encontradas</option> : <>
                <option value="eligible">Candidatos evaluados</option>
                <option value="authorization">Requieren autorización</option>
                <option value="undecided">Pendientes de decisión</option>
                <option value="blocked">Bloqueados</option>
              </>}
            </Select>}
          </FormField>
          <FormField label="Ordenar por">
            {binding => <Select {...binding} value={sort} onChange={event => setSort(event.target.value)}>
              <option value="size">Mayor tamaño</option>
              <option value="origin">Fecha de origen</option>
              <option value="date">Análisis más reciente</option>
              <option value="state">Disponibilidad</option>
            </Select>}
          </FormField>
        </div>
        {surface === "cleanup" && <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="compact" disabled={busy || reviewPending || inventoryOutdated || atSelectionLimit || !selectableCandidates.length}
            onClick={() => includeFolders(selectableCandidates)}>Seleccionar candidatos visibles</Button>
          <Button variant="ghost" size="compact" disabled={busy}
            onClick={() => void refreshEvaluation()}>Actualizar evaluación</Button>
          {atSelectionLimit && <span role="status">Límite alcanzado. Puedes seleccionar hasta 100 carpetas.</span>}
        </div>}
        {!busy && !visible.length && <p className={`${sectionStyle} p-4 text-cw-text-secondary`}>
          {rows.length ? "Sin coincidencias." : observation > 0 ? "No se encontraron carpetas." : "Analiza este espacio para consultar sus carpetas."}
        </p>}
        {displayed.length > 0 && <div className={`${sectionStyle} divide-y divide-cw-border-divider`}>
          <div aria-hidden="true" className={`storageRowSummary bg-cw-surface-secondary px-3 py-2 text-cw-label ${surface === "cleanup" ? "ps-[2.75rem]" : ""}`}>
            <span>Encargo / Carpeta</span><span>Tamaño</span><span>{surface === "cleanup" ? "Evaluación" : "Disponibilidad"}</span>
          </div>
          {[...groups].map(([origin, folders]) => (
            <section key={origin ?? "other"} className="divide-y divide-cw-border-divider">
              {surface === "inventory" && <h3 className="bg-cw-surface-secondary px-3 py-1 text-cw-label text-cw-text-secondary">
                {origin ? `Jornada ${origin}` : "Sin jornada vinculada"}
              </h3>}
              {folders.map(renderRow)}
            </section>
          ))}
        </div>}
        {visible.length > limit && <Button className="justify-self-start" variant="outline" size="compact"
          onClick={() => setLimit(limit + 40)}>Mostrar más carpetas</Button>}
        {surface === "cleanup" && selected.length > 0 && (
          <section aria-label="Selección de limpieza" className={`${sectionStyle} sticky bottom-0 grid gap-2 border-cw-border-control p-3 shadow-cw-floating`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="status">
                <p className="text-cw-button">{folderCount(selected.length)} en la selección</p>
                <p className="text-cw-caption text-cw-text-secondary">{selectedSize}{!selectionIsOutdated && " · Tamaño lógico candidato"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="compact" disabled={busy || reviewPending} onClick={clearSelection}>Quitar selección</Button>
                {selectionIsOutdated && <Button variant="outline" size="compact" disabled={busy || reviewPending} onClick={() => void updateSelection()}>
                  Actualizar selección
                </Button>}
                <Button variant="primary" size="compact" disabled={busy || reviewPending || selectionIsOutdated}
                  onClick={() => launchReview(selected)}>Revisar selección</Button>
              </div>
            </div>
            {hiddenOutdated.length > 0 && <details>
              <summary className={disclosure}>Incidencias fuera de la vista ({hiddenOutdated.length})</summary>
              <ul className="grid gap-1">{hiddenOutdated.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2 text-cw-caption">
                <span>{row.path} · Selección desactualizada. {rowsById.get(row.id)?.reason}</span>
                <Button variant="ghost" size="compact" disabled={busy || reviewPending}
                  onClick={() => removeFolder(row.id)}>Quitar de la selección</Button>
              </li>)}</ul>
            </details>}
          </section>
        )}
        {summary && <details>
          <summary className={disclosure}>Datos históricos del almacenamiento</summary>
          <p>Envíos confirmados (histórico) · {formatSize(summary.sent ?? 0)} de tamaño lógico registrado.</p>
          <CleanupHistory events={summary.history} />
        </details>}
      </section>
      {laboratory && surface === "inventory" && <div className="mt-3">
        <SupervisedLab />
        <div className="cw-ui flex flex-wrap gap-2 bg-transparent">
          <Button variant="ghost" size="compact" onClick={() => invoke("launch_lab").catch(failure)}>Abrir laboratorio en otra ventana</Button>
          <Button variant="ghost" size="compact" onClick={() => invoke("open_recycle_bin").catch(failure)}>Abrir Papelera de Windows</Button>
        </div>
      </div>}
    </>
  );
}
