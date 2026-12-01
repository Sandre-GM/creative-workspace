import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { SupervisedLab } from "./SupervisedLab";
import { formatSize } from "./presentation";
import type { StorageScan } from "./useStorageScan";
import {
  candidateSize, CleanupFolder, CleanupHistory, CleanupReview, logicalSize,
  sameCleanupSelection, type CleanupEvent, type CleanupRow,
} from "./CleanupReview";
type Summary = {
  total: number | null;
  sent: number;
  warning: string;
  history: CleanupEvent[];
};
const selectionLimit = 100;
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
      <summary>{parts[parts.length - 1] ?? "Ver subcarpetas"}</summary>
      {busy && <small>Leyendo…</small>}
      {error && <small role="alert">{error}</small>}
      {items?.length === 0 && <small>Sin subcarpetas.</small>}
      <ul>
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
}: {
  client: number;
  active: boolean;
  openJob: (id: number) => void;
  storageScan: StorageScan;
}) {
  const [rows, setRows] = useState<CleanupRow[]>([]),
    [selected, select] = useState<CleanupRow[]>([]),
    [working, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("size"),
    [mode, setMode] = useState("all"),
    [limit, setLimit] = useState(40);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [surface, setSurface] = useState<"inventory" | "cleanup">("inventory");
  const [review, setReview] = useState<{ rows: readonly CleanupRow[]; sequential: boolean } | null>(null);
  const [invalidated, setInvalidated] = useState<readonly number[]>([]);
  const cleanupHeading = useRef<HTMLHeadingElement>(null);
  const observation = storageScan.observations[client] ?? 0;
  const [loadedObservation, setLoadedObservation] = useState(observation);
  const inventoryOutdated = observation !== loadedObservation;
  const activeScan = storageScan.active;
  const clientScanning = activeScan?.client === client;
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
  }, [active, client, observation]);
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
      setMessage(
        r.protected
          ? "Protección del inventario retirada."
          : "Recurso protegido.",
      );
    } catch (e) {
      setError(String(e));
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
      return latest ? [latest] : [];
    });
    select(current);
    setInvalidated([]);
    setMessage(current.length === selected.length
      ? "Selección actualizada. Revisa los dictámenes antes de continuar."
      : "Selección actualizada. Las carpetas que ya no figuran en el inventario se quitaron.");
  }

  const pendingDecision = (row: CleanupRow) => row.claims.some(claim =>
    claim.retention === "unspecified" && claim.lifecycle !== "removed");
  const query = search.trim().toLocaleLowerCase();
  const visible = rows
    .filter(
      (r) =>
        (mode === "all" ||
          (mode === "eligible" && r.eligible) ||
          (mode === "missing" && r.state === "Ruta no encontrada") ||
          (mode === "undecided" && pendingDecision(r)) ||
          (mode === "blocked" && !r.eligible && !pendingDecision(r))) &&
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
  return (
    <div>
      <h2 id="storage-heading" tabIndex={-1}>Archivos y almacenamiento</h2>
      <dl className="storageSummary">
        {[
          [
            "Total lógico analizado",
            summary?.total == null ? "Sin medición" : formatSize(summary.total),
          ],
          ...(surface === "cleanup" ? [
            ["Tamaño lógico candidato", candidateSize(rows)],
            ["Carpetas seleccionadas", String(selected.length)],
            ["Subtotal candidato de la selección", selectedSize],
          ] : []),
          ["Envíos confirmados (histórico)", summary ? formatSize(summary.sent ?? 0) : "Sin consulta"],
          ["Liberado físicamente", "Sin medición"],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {summary?.warning && (
        <p role="status">Análisis con limitaciones · {summary.warning}</p>
      )}
      <div className="actions">
        <button disabled={busy || activeScan !== null} onClick={() => {
          setError("");
          setMessage("");
          void storageScan.start(client, "storage");
        }}>
          Analizar carpetas
        </button>
        {scanningHere && (
          <button
            className="secondary"
            disabled={activeScan.cancelling}
            onClick={() => storageScan.cancel(client, "storage")}
          >
            Cancelar análisis
          </button>
        )}
      </div>
      <p role="status" className="feedback">
        {scanningHere
          ? activeScan.cancelling ? "Cancelando el análisis…" : "Analizando las carpetas del cliente…"
          : activeScan ? "Hay otro análisis en curso."
            : message || (scanResult?.status !== "error" ? scanResult?.message : "")}
      </p>
      {(error || (scanningHere && activeScan.cancelError) || scanResult?.status === "error") && (
        <p role="alert" className="error">
          {error || (scanningHere && activeScan.cancelError) || scanResult?.message}
        </p>
      )}
      <div className="actions tabs" role="group" aria-label="Vistas de Archivos">
        <button aria-pressed={surface === "inventory"} className={surface === "inventory" ? "" : "secondary"}
          disabled={busy} onClick={() => { setSurface("inventory"); setMode("all"); setLimit(40); }}>Inventario</button>
        <button aria-pressed={surface === "cleanup"} className={surface === "cleanup" ? "" : "secondary"}
          disabled={busy} onClick={() => { setSurface("cleanup"); setMode("all"); setLimit(40); }}>Limpiar archivos</button>
      </div>
      {surface === "cleanup" && <>
        <h3 tabIndex={-1} ref={cleanupHeading}>Limpieza</h3>
        <p>Retirada no habilitada. Los tamaños corresponden al inventario lógico.</p>
        <button className="secondary" disabled={busy} onClick={() => void refreshEvaluation()}>Actualizar evaluación</button>
        <CleanupHistory events={summary?.history ?? []} />
      </>}
      {surface === "cleanup" && selected.length > 0 && (
        <details open>
          <summary>Vista previa · {folderCount(selected.length)}</summary>
          <ul>
            {selected.map((row) => (
              <li key={row.id}>
                <strong>{row.path}</strong> · {logicalSize(row.bytes)} · {row.reason}{" "}
                {outdated(row) && <strong>Selección desactualizada. {rowsById.get(row.id)?.reason}</strong>}{" "}
                <button
                  className="secondary"
                  disabled={clientScanning}
                  onClick={() => removeFolder(row.id)}
                >
                  Quitar de la selección
                </button>
              </li>
            ))}
          </ul>
          <div className="actions">
            {selectionIsOutdated && (
              <button disabled={busy} onClick={() => void updateSelection()}>Actualizar selección</button>
            )}
            <button disabled={busy || selectionIsOutdated}
              onClick={() => setReview({ rows: selected, sequential: false })}>Revisar selección</button>
            <button className="secondary" disabled={busy || selectionIsOutdated}
              onClick={() => setReview({ rows: selected, sequential: true })}>Revisión secuencial</button>
          </div>
        </details>
      )}
      {review && (
        <CleanupReview client={client} rows={review.rows} sequential={review.sequential}
          onClose={(stale, abandoned) => {
            if (abandoned) clearSelection();
            else if (stale.length) setInvalidated(previous => [...new Set([...previous, ...stale])]);
            setReview(null);
            void refreshEvaluation();
            cleanupHeading.current?.focus();
          }} />
      )}
      <div className="filtergrid storageFilters">
        <label>
          Buscar carpeta o encargo
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(40);
            }}
          />
        </label>
        <label>
          Mostrar
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              setLimit(40);
            }}
          >
            <option value="all">{surface === "inventory" ? "Todo el inventario" : "Todas las evaluaciones"}</option>
            {surface === "inventory" ? <option value="missing">Rutas no encontradas</option> : <>
              <option value="eligible">Candidatos evaluados</option>
              <option value="undecided">Pendientes de decisión</option>
              <option value="blocked">Bloqueados</option>
            </>}
          </select>
        </label>
        <label>
          Ordenar por
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="size">Mayor tamaño</option>
            <option value="origin">Fecha de origen</option>
            <option value="date">Análisis más reciente</option>
            <option value="state">Disponibilidad</option>
          </select>
        </label>
      </div>
      {surface === "cleanup" && (
        <div className="actions">
          <button className="secondary" disabled={busy || inventoryOutdated || atSelectionLimit || !selectableCandidates.length}
            onClick={() => includeFolders(selectableCandidates)}>Seleccionar candidatos visibles</button>
          <button className="secondary" disabled={busy || !selected.length}
            onClick={clearSelection}>Limpiar selección</button>
          {atSelectionLimit && <span role="status">Límite alcanzado. Puedes seleccionar hasta 100 carpetas.</span>}
        </div>
      )}
      {!busy && !visible.length && (
        <p>
          {rows.length
            ? "Sin coincidencias."
            : observation > 0
              ? "No se encontraron carpetas."
              : "Analiza este espacio para consultar sus carpetas."}
        </p>
      )}
      {displayed.map((r) => (
        <article className={surface === "cleanup" ? "inventoryRow cleanupInventoryRow" : "inventoryRow"} key={r.id}>
          <details>
            <summary>
              <strong>{r.path.split(/[\\/]/).join(" › ")}</strong>
              <span>
                {r.kind} · {r.state}
                {surface === "cleanup" && (r.eligible ? " · Candidato para limpieza" :
                  pendingDecision(r) ? " · Pendiente de decisión" : " · Candidato bloqueado")}
              </span>
              <b>{logicalSize(r.bytes)}</b>
            </summary>
            <p>
              Carpeta de fecha de origen · {r.origin ?? "Sin fecha vinculada"}
            </p>
            <CleanupFolder row={r} />
            {surface === "cleanup" && (
              <button className="secondary" disabled={busy || inventoryOutdated}
                onClick={() => setReview({ rows: [r], sequential: false })}>Revisar carpeta</button>
            )}
            <p>
              {r.retired
                ? "Retirada registrada el " + new Date(r.retired).toLocaleString("es-MX")
                : r.state === "Ruta no encontrada"
                  ? "Ausencia detectada. Se conserva la ruta histórica."
                  : ""}
            </p>
            {surface === "inventory" && r.state === "Disponible" && (
              <Subfolders key={r.checked} client={client} id={r.id} />
            )}
            {surface === "inventory" && r.claims.map((c) => (
              <div className="actions" key={c.job + "-" + c.revision}>
                <button className="jobtitle" onClick={() => openJob(c.job)}>
                  {c.name} ·{" "}
                  {c.revision ? "Revisión #" + c.revision : "Original"}
                </button>
                {c.link && (
                  <button
                    className="secondary"
                    onClick={() =>
                      invoke("open_delivery", {
                        client,
                        job: c.job,
                        id: c.link,
                      }).catch(failure)
                    }
                  >
                    Abrir entrega histórica
                  </button>
                )}
              </div>
            ))}
            {surface === "inventory" && <div className="actions">
              {["Disponible", "Parcial", "Requiere revisión"].includes(
                r.state,
              ) && (
                <button
                  className="secondary"
                  onClick={() =>
                    invoke("storage_open", { client, id: r.id }).catch(failure)
                  }
                >
                  Abrir carpeta
                </button>
              )}
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void protect(r)}
              >
                {r.protected
                  ? "Quitar protección del inventario"
                  : "Proteger carpeta y descendientes"}
              </button>
            </div>}
          </details>
          {surface === "cleanup" && (
            <label className="cleanupRowSelection">
              <input
                type="checkbox"
                aria-label={`Incluir en la revisión: ${r.path}`}
                disabled={busy || inventoryOutdated || (atSelectionLimit && !selectedIds.has(r.id))}
                checked={selectedIds.has(r.id)}
                onChange={event => event.target.checked ? includeFolders([r]) : removeFolder(r.id)}
              />
              Incluir
            </label>
          )}
        </article>
      ))}
      {visible.length > limit && (
        <button className="secondary" onClick={() => setLimit(limit + 40)}>
          Mostrar más carpetas
        </button>
      )}
      {surface === "inventory" && (
        <>
          <SupervisedLab />
          <div className="actions">
            <button className="secondary" onClick={() => invoke("launch_lab").catch(failure)}>Abrir laboratorio en otra ventana</button>
            <button className="secondary" onClick={() => invoke("open_recycle_bin").catch(failure)}>Abrir Papelera de Windows</button>
          </div>
        </>
      )}
    </div>
  );
}
