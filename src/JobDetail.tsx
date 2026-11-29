import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

import {
  productionLabels,
  retentionLabels,
  folderLabel,
  type Job,
} from "./JobState";
import { deliveryCycleLabel, deriveJobContext } from "./jobContext";
import { JobSituation } from "./JobContextView";
import { CleanupFolder, CleanupHistory, CleanupReview, type CleanupAssessment } from "./CleanupReview";
import { formatSize } from "./presentation";
import { DeliveryLink, openDelivery, type DeliveryReference } from "./JobAccess";
import type { StorageScan } from "./useStorageScan";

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

function CleanupReasons({ client, record, storageScan }: { client: number; record: Job; storageScan: StorageScan }) {
  const launcher = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [assessment, setAssessment] = useState<{ observation: number; rows: CleanupAssessment[] } | null>(null);
  const [error, setError] = useState("");
  const [update, setUpdate] = useState(0);
  const [review, setReview] = useState<CleanupAssessment | null>(null);
  const [stale, setStale] = useState(false);
  const [outdatedEvidence, setOutdatedEvidence] = useState<number | null>(null);
  const observation = storageScan.observations[client] ?? 0;
  const observationChanged = assessment !== null && assessment.observation !== observation;
  const rows = assessment?.observation === observation ? assessment.rows : null;
  const activeScan = storageScan.active;
  const clientScanning = activeScan?.client === client;
  const scanningHere = clientScanning && activeScan.source === record.id;
  const scanResult = storageScan.result?.client === client && storageScan.result.source === record.id
    ? storageScan.result : null;
  const needsAnalysis = rows !== null && (outdatedEvidence === observation || rows.length === 0 || rows.some(row =>
    (row.eligible && !row.has_evidence) || row.measured === null || row.state === "Parcial" ||
    row.reason === "Repetir el análisis después de verificar la entrega."));
  useEffect(() => {
    if (!open) return;
    let active = true;
    if (observationChanged) {
      setReview(null);
      setStale(true);
    }
    setAssessment(null);
    setError("");
    invoke<CleanupAssessment[]>("storage_assessment", { client, job: record.id })
      .then(rows => { if (active) setAssessment({ observation, rows }); })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [client, open, record, update, observation]);
  return (
    <section>
      <button ref={launcher} className="secondary" aria-expanded={open} onClick={() => {
        setAssessment(null);
        setOpen(!open);
      }}>Revisar archivos</button>
      {open && (
        <>
          <h4>Evaluación de limpieza</h4>
          <JobSituation context={deriveJobContext(record)} />
          <p>Disponibilidad del encargo · {folderLabel(record)} · {retentionLabels[record.retention]}</p>
          {stale && <p role="status">Revisa la evaluación actualizada antes de comprobar una carpeta.</p>}
          {error && <p role="alert">{error}</p>}
          {!error && rows === null && <p role="status">Cargando evaluación…</p>}
          {rows?.length === 0 && <p>Sin medición de una carpeta vinculada.</p>}
          {(needsAnalysis || scanningHere || scanResult) && (
            <>
              {needsAnalysis && <p>El análisis abarca todo el inventario del cliente.</p>}
              <div className="actions">
                {needsAnalysis && (
                  <button className="secondary" disabled={activeScan !== null}
                    onClick={() => void storageScan.start(client, record.id)}>Analizar carpetas del cliente</button>
                )}
                {scanningHere && (
                  <button className="secondary" disabled={activeScan.cancelling}
                    onClick={() => storageScan.cancel(client, record.id)}>Cancelar análisis</button>
                )}
              </div>
              <p role="status">
                {scanningHere
                  ? activeScan.cancelling ? "Cancelando el análisis…" : "Analizando las carpetas del cliente…"
                  : activeScan ? "Hay otro análisis en curso."
                    : scanResult?.status !== "error" ? scanResult?.message : null}
              </p>
              {scanningHere && activeScan.cancelError && <p role="alert">{activeScan.cancelError}</p>}
              {scanResult?.status === "error" && <p role="alert">{scanResult.message}</p>}
            </>
          )}
          {rows?.map(row => (
            <article key={row.id}>
              <CleanupFolder row={row} job={record.id} />
              <CleanupHistory events={row.history} />
              <button className="secondary" disabled={clientScanning} onClick={() => setReview(row)}>Revisar carpeta</button>
            </article>
          ))}
          {review && !observationChanged && (
            <CleanupReview client={client} job={record.id} rows={[review]} sequential={false}
              onClose={(outdated, _abandoned, needsAnalysis) => {
                setStale(outdated.length > 0);
                if (needsAnalysis) setOutdatedEvidence(observation);
                setAssessment(null);
                setReview(null);
                setUpdate(previous => previous + 1);
                launcher.current?.focus();
              }} />
          )}
        </>
      )}
    </section>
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
}: {
  client: number;
  record: Job;
  source?: Job;
  openSource: (id: number) => void;
  refresh: () => Promise<void>;
  storageScan: StorageScan;
}) {
  const job = record.id;
  const [tab, setTab] = useState("Entregas");
  const [form, setForm] = useState("");
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(false);
  const [size, setSize] = useState("");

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
    mounted.current = true;
    async function open() {
      setChecking(true);
      try {
        await invoke("check_folder", { client, job });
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
  }, [client, job]);
  async function act(task?: () => Promise<unknown>, success = "") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task?.();
      await Promise.all([load(), refresh()]);
      if (success) setMessage(success);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function command(name: string, args: Record<string, unknown> = {}) {
    return invoke(name, { client, job, ...args });
  }
  const latest = data?.deliveries.find((d) => d.url);
  const currentDeliveries = data?.deliveries.filter((d) => d.revision === record.current_revision) ?? [];
  const historicalDeliveries = data?.deliveries.filter((d) => d.revision !== record.current_revision) ?? [];
  function renderDelivery(d: Delivery) {
    const requiredForClose = d.revision === record.current_revision && record.close_rule === "verified";
    const revisionTitle = data?.revisions.find((r) => r.id === d.revision)?.title;
    return (
      <article key={d.id}>
        <strong>
          Entrega #{d.id} · {d.medium}
        </strong>
        <p>
          {d.date} · {deliveryCycleLabel(d.revision, record.current_revision)}
          {revisionTitle && ` · ${revisionTitle}`}
        </p>
        {d.notes && <p>{d.notes}</p>}
        {d.url && <DeliveryLink url={d.url} open={() => void act(() => openDelivery(client, job, d.id))} />}
        <p>
          {d.verified_at
            ? "Verificada manualmente · " +
              new Date(d.verified_at).toLocaleString("es-MX")
            : requiredForClose
              ? "Pendiente de verificación manual para el cierre"
              : "Verificación manual disponible (opcional para el cierre)"}
        </p>
        {d.verification && <p>{d.verification}</p>}
        {!d.verified_at &&
          (confirm === d.id ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await command("verify_delivery", {
                    id: d.id,
                    note: evidence,
                  });
                  setConfirm(null);
                  setEvidence("");
                }, "Entrega verificada manualmente.");
              }}
            >
              <label>
                Materiales que comprobaste (opcional)
                <textarea
                  maxLength={2000}
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                />
              </label>
              <p>
                Confirma que los materiales acordados están
                disponibles en el destino de esta entrega.
              </p>
              <button>Confirmar disponibilidad</button>{" "}
              <button
                type="button"
                className="secondary"
                onClick={() => setConfirm(null)}
              >
                Cancelar
              </button>
            </form>
          ) : (
            <button
              className="secondary"
              onClick={() => {
                setForm("");
                setConfirm(d.id);
                setEvidence("");
              }}
            >
              Verificar manualmente
            </button>
          ))}
      </article>
    );
  }

  function update(field: string, value: string) {
    void act(
      () => command("update_state", { field, value }),
      field === "retention"
        ? "Política de conservación guardada."
        : "Cambio guardado.",
    );
  }
  async function check() {
    setChecking(true);
    try {
      await act(() => command("check_folder"), "Comprobación terminada.");
    } finally {
      setChecking(false);
    }
  }
  return (
    <section className="sheet">
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void act()}
          >
            Recargar ficha
          </button>
        </p>
      )}
      <p role="status" className="feedback">
        {message}
      </p>
      {data ? (
        <fieldset disabled={busy}>
          <div className="cycleHeader">
            {" "}
            <label>
              Estado de producción
              <select
                value={record.production}
                onChange={(e) => update("production", e.target.value)}
              >
                {Object.entries(productionLabels).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="actions">
            {data.revisions[0]?.folder && data.revisions[0].accessible && (
              <button
                className="secondary"
                onClick={() =>
                  void act(() =>
                    command("open_revision", { id: data.revisions[0].id }),
                  )
                }
              >
                Abrir carpeta de revisión vigente
              </button>
            )}
            {record.folder && record.availability === "available" && (
              <button
                className="secondary"
                onClick={() => void act(() => command("open_job"))}
              >
                Abrir carpeta local
              </button>
            )}
            {latest && (
              <button
                className="secondary"
                onClick={() =>
                  void act(() => command("open_delivery", { id: latest.id }))
                }
              >
                Abrir enlace · entrega #{latest.id} · {deliveryCycleLabel(latest.revision, record.current_revision)}
              </button>
            )}
          </div>
          {source && <article>
            <h3>Trabajo relacionado</h3>
            <p>{record.relation_kind === "adjustment" ? "Ajuste de" : "Basado en"}{" "}
              <button className="jobtitle" onClick={() => openSource(source.id)}>{source.name} · #{source.id}</button>
              {" · "}{source.day} · {productionLabels[source.production]}
            </p>
            {source.link_id && <button className="secondary" onClick={() => void invoke("open_delivery", {client, job:source.id, id:source.link_id}).catch(e => setError(String(e)))}>Abrir último enlace registrado del origen</button>}
          </article>}
          <div
            className="actions tabs"
            role="group"
            aria-label="Secciones del encargo"
          >
            {["Entregas", "Archivos", ...(data.revisions.length ? ["Historial de revisiones"] : [])].map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                className={tab === t ? "" : "secondary"}
                onClick={() => {
                  setTab(t);
                  setForm("");
                  setConfirm(null);
                  setMessage("");
                }}
              >
                {t}
                {t === "Historial de revisiones"
                  ? " · " + data.revisions.length
                  : t === "Entregas"
                    ? " · " + data.deliveries.length
                    : ""}
              </button>
            ))}
          </div>
          {tab === "Archivos" && (
            <article>
              <h3>Carpeta de trabajo</h3>
              <p className="path">{data.original ?? "Sin ruta registrada"}</p>
              <p role="status">
                {checking ? "Comprobando carpeta…" : folderLabel(record)} ·{" "}
                {record.checked_at
                  ? new Date(record.checked_at).toLocaleString("es-MX")
                  : "Sin comprobación registrada"}
              </p>
              <div className="actions">
                <button onClick={() => void check()}>
                  {record.availability === "unknown"
                    ? "Reintentar comprobación"
                    : "Comprobar carpeta"}
                </button>
                {record.folder && record.availability === "available" && (
                  <button
                    className="secondary"
                    onClick={() =>
                      void act(async () => {
                        const s = await invoke<{
                          bytes: number;
                          files: number;
                          skipped: number;
                        }>("scan_job", { client, job });
                        setSize(
                          formatSize(s.bytes) +
                            " · " +
                            s.files +
                            " archivos · " +
                            s.skipped +
                            " omitidos",
                        );
                      })
                    }
                  >
                    Medir tamaño
                  </button>
                )}
              </div>
              {size && <p role="status">{size}</p>}
              <CleanupReasons client={client} record={record} storageScan={storageScan} />
              {record.retention === "conflict" && (
                <p role="status">
                  Opciones anteriores:{" "}
                  {[
                    data.policy.keep_local && "conservar",
                    data.policy.protected && "proteger",
                    data.policy.review_cleanup && "revisar",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  . Elige la decisión que debe aplicarse.
                </p>
              )}
              <label>
                Política de conservación
                <select
                  value={record.retention}
                  onChange={(e) => update("retention", e.target.value)}
                >
                  {Object.entries(retentionLabels)
                    .filter(([v]) =>
                      ["keep", "protect", "review", record.retention].includes(
                        v,
                      ),
                    )
                    .map(([v, l]) => (
                      <option
                        disabled={v === "conflict" || v === "unspecified"}
                        value={v}
                        key={v}
                      >
                        {l}
                      </option>
                    ))}
                </select>
              </label>
            </article>
          )}
          {tab === "Historial de revisiones" && (
            <>
              {data.revisions.map((r) => (
                <article key={r.id}>
                  <strong>{r.title}</strong> · #{r.id}
                  {r.scope ? " · Scope #" + r.scope : ""} ·{" "}
                  {new Date(r.created).toLocaleDateString("es-MX")}
                  <p className="path">
                    {r.folder ?? "Usa la ruta original cuando está disponible."}
                  </p>
                  {r.folder && !r.accessible && (
                    <p>
                      No hay copia local accesible en la ruta de esta revisión.
                    </p>
                  )}
                  {!r.folder && (
                    <button
                      className="secondary"
                      onClick={() =>
                        void act(() =>
                          command("link_revision_folder", { id: r.id }),
                        )
                      }
                    >
                      Vincular carpeta existente
                    </button>
                  )}
                  {r.accessible && (
                    <button
                      className="secondary"
                      onClick={() =>
                        void act(() => command("open_revision", { id: r.id }))
                      }
                    >
                      Abrir carpeta de revisión
                    </button>
                  )}
                </article>
              ))}
            </>
          )}
          {tab === "Entregas" && (
            <>
              <div className="actions">
                <button
                  aria-expanded={form === "delivery"}
                  onClick={() => {
                    setRevision(record.current_revision?.toString() ?? "");
                    setForm(form ? "" : "delivery");
                    setConfirm(null);
                  }}
                >
                  {form ? "Cerrar formulario" : "Registrar entrega"}
                </button>
              </div>
              {form === "delivery" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(async () => {
                      await command("record_delivery", {
                        input: {
                          revision: revision ? Number(revision) : null,
                          date,
                          medium,
                          url: url.trim() || null,
                          notes,
                          token,
                        },
                      });
                      setToken(crypto.randomUUID());
                      setNotes("");
                      setUrl("");
                      setForm("");
                    }, "Entrega registrada.");
                  }}
                >
                  <h4>Registrar entrega</h4>
                  {data.revisions.length > 0 && <label>
                    Trabajo entregado
                    <select
                      value={revision}
                      onChange={(e) => setRevision(e.target.value)}
                    >
                      <option value="">Encargo original</option>
                      {data.revisions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title} · #{r.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  }
                  <label>
                    Fecha de entrega
                    <input
                      required
                      type="date"
                      max={localDay()}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                  <label>
                    Medio
                    <select
                      value={medium}
                      onChange={(e) => setMedium(e.target.value)}
                    >
                      {[
                        "Entrega directa",
                        "Dropbox",
                        "Google Drive",
                        "Correo",
                        "Otro",
                      ].map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Enlace HTTPS (opcional)
                    <input
                      type="url"
                      value={url}
                      maxLength={8192}
                      onChange={(e) => setUrl(e.target.value)}
                    />
                  </label>
                  <label>
                    Observaciones (opcional)
                    <textarea
                      value={notes}
                      maxLength={4000}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </label>
                  <button>Guardar entrega</button>
                </form>
              )}
              <h4>Entregas del ciclo vigente</h4>
              {currentDeliveries.length ? currentDeliveries.map(renderDelivery) : (
                <p>{historicalDeliveries.length ? "Aún no hay entregas en el ciclo vigente." : "Aún no hay entregas."}</p>
              )}
              {historicalDeliveries.length > 0 && (
                <details className="historicalDeliveries">
                  <summary>Entregas históricas</summary>
                  {historicalDeliveries.map(renderDelivery)}
                </details>
              )}
            </>
          )}
        </fieldset>
      ) : (
        !error && <p role="status">Cargando ficha…</p>
      )}
    </section>
  );
}
