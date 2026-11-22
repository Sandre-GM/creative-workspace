import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { formatSize } from "./presentation";
type Claim = {
  job: number;
  name: string;
  revision: number | null;
  link: number | null;
};
type Row = {
  id: number;
  path: string;
  absolute: string;
  origin: string | null;
  kind: string;
  checked: string;
  state: string;
  risk: string;
  bytes: number | null;
  files: number | null;
  measured: string | null;
  skipped: number;
  protected: boolean;
  retired: string | null;
  claims: Claim[];
  eligible: boolean;
  reason: string;
};
const originKey = (day: string | null) =>
  day ? day.slice(6) + day.slice(0, 2) + day.slice(3, 5) : "";
const time = (value: string | null) =>
  value ? new Date(value).toLocaleString("es-MX") : "Sin medición";
export function Storage({
  client,
  root,
  openJob,
}: {
  client: number;
  root: string;
  openJob: (id: number) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]),
    [selected, select] = useState<number[]>([]),
    [busy, setBusy] = useState(false),
    [fresh, setFresh] = useState(false);
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("size"),
    [mode, setMode] = useState("all"),
    [limit, setLimit] = useState(40);
  useEffect(() => {
    let mounted = true;
    setBusy(true);
    invoke<Row[]>("storage_list", { client })
      .then((r) => {
        if (mounted) setRows(r);
      })
      .catch((e) => {
        if (mounted) setError(String(e));
      })
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => {
      mounted = false;
      void invoke("storage_cancel", { client }).catch(() => {});
    };
  }, [client]);
  const [scanning, setScanning] = useState(false);
  async function run() {
    select([]);
    setFresh(false);
    setBusy(true);
    setScanning(true);
    setError("");
    setMessage("Analizando las carpetas del espacio…");
    try {
      setRows(await invoke<Row[]>("storage_scan", { client }));
      setFresh(true);
      setMessage("Inventario actualizado.");
    } catch (e) {
      setError(String(e));
      setMessage("");
    } finally {
      setBusy(false);
      setScanning(false);
    }
  }
  async function protect(r: Row) {
    setBusy(true);
    setError("");
    try {
      setRows(
        await invoke<Row[]>("storage_protect", {
          client,
          id: r.id,
          protected: !r.protected,
        }),
      );
      select([]);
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
  const candidates = rows.filter((r) => r.eligible),
    chosen = candidates.filter((r) => selected.includes(r.id));
  const sum = (a: Row[]) => a.reduce((n, r) => n + (r.bytes ?? 0), 0);
  const query = search.trim().toLocaleLowerCase();
  const visible = rows
    .filter(
      (r) =>
        (mode === "all" ||
          (mode === "eligible"
            ? r.eligible
            : r.state === "Ruta no encontrada")) &&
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
  function failure(e: unknown) {
    setError(String(e));
  }
  return (
    <div>
      <h2>Archivos y almacenamiento</h2>
      <div className="actions">
        <button disabled={busy} onClick={() => void run()}>
          Analizar carpetas
        </button>
        {scanning && (
          <button
            className="secondary"
            onClick={() => invoke("storage_cancel", { client }).catch(failure)}
          >
            Cancelar análisis
          </button>
        )}
      </div>
      <p role="status" className="feedback">
        {message}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <h3>Simulación de limpieza</h3>
      <p>
        Estimación basada en los tamaños lógicos de la última medición. La
        simulación conserva los archivos en su ubicación.
      </p>
      <dl className="storageSummary">
        {[
          ["Espacio candidato", formatSize(sum(candidates))],
          ["Seleccionado", formatSize(sum(chosen))],
          ["Liberado", "0 B"],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {!fresh && rows.length > 0 && (
        <p>Actualiza el análisis para seleccionar carpetas.</p>
      )}
      {chosen.length > 0 && (
        <details open>
          <summary>Vista previa · {chosen.length} carpetas</summary>
          <ul>
            {chosen.map((r) => (
              <li key={r.id}>
                <strong>{r.absolute || [root, r.path].join(" / ")}</strong> ·{" "}
                {formatSize(r.bytes ?? 0)} · {r.claims[0]?.name}
                <br />
                {r.reason}{" "}
                <button
                  className="secondary"
                  onClick={() => select(selected.filter((id) => id !== r.id))}
                >
                  Quitar de la selección
                </button>
              </li>
            ))}
          </ul>
          <p>
            Los archivos pueden cambiar después del análisis. El espacio físico
            recuperable puede diferir de la suma indicada.
          </p>
        </details>
      )}
      <div className="filtergrid">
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
            <option value="all">Todo el inventario</option>
            <option value="eligible">Candidatas</option>
            <option value="missing">Rutas no encontradas</option>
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
      {!busy && !visible.length && (
        <p>
          {rows.length
            ? "Sin coincidencias."
            : fresh
              ? "No se encontraron carpetas."
              : "Analiza este espacio para consultar sus carpetas."}
        </p>
      )}
      {visible.slice(0, limit).map((r) => (
        <article className="inventoryRow" key={r.id}>
          <details>
            <summary>
              <strong>{r.path}</strong>
              <span>
                {r.kind} · {r.state}
                {r.eligible ? " · Candidata" : ""}
              </span>
              <b>{r.bytes === null ? "Sin medición" : formatSize(r.bytes)}</b>
            </summary>
            <p>
              Carpeta de fecha de origen · {r.origin ?? "Sin fecha vinculada"}
            </p>
            <p className="path">{r.absolute || [root, r.path].join(" / ")}</p>
            <p>
              {r.retired
                ? "Retirada registrada el " + time(r.retired)
                : r.state === "Ruta no encontrada"
                  ? "Ausencia detectada. Se conserva la ruta histórica."
                  : ""}
            </p>
            <p>
              {r.bytes === null
                ? "Sin tamaño conocido"
                : r.bytes.toLocaleString("es-MX") +
                  " bytes · " +
                  r.files +
                  " archivos"}{" "}
              · {r.skipped} omitidos
            </p>
            <p>
              Medición: {time(r.measured)} · Última comprobación:{" "}
              {time(r.checked)}
            </p>
            <p>
              {r.eligible ? "Candidata" : "Fuera de la selección"} · {r.reason}{" "}
              {r.risk}
            </p>
            {r.claims.map((c) => (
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
            <div className="actions">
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
                  : "Proteger recurso"}
              </button>
              {r.eligible && (
                <label>
                  <input
                    type="checkbox"
                    disabled={!fresh || busy}
                    checked={selected.includes(r.id)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selected, r.id]
                          : selected.filter((id) => id !== r.id),
                      )
                    }
                  />{" "}
                  Incluir en simulación
                </label>
              )}
            </div>
          </details>
        </article>
      ))}
      {visible.length > limit && (
        <button className="secondary" onClick={() => setLimit(limit + 40)}>
          Mostrar más carpetas
        </button>
      )}
    </div>
  );
}
