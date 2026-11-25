import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

import {
  productionLabels,
  retentionLabels,
  folderLabel,
  type Job,
} from "./JobState";
import { formatSize } from "./presentation";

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
type Delivery = {
  id: number;
  revision: number | null;
  date: string;
  medium: string;
  url: string | null;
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

type Assessment = {
  path: string;
  state: string;
  reason: string;
  risk: string;
  eligible: boolean;
};

function CleanupReasons({ client, record }: { client: number; record: Job }) {
  const [rows, setRows] = useState<Assessment[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setRows(null);
    setError("");
    invoke<Assessment[]>("storage_assessment", { client, job: record.id })
      .then(result => { if (active) setRows(result); })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [client, record]);
  return (
    <section>
      <h4>Evaluación de limpieza</h4>
      {error && <p role="alert">{error}</p>}
      {!error && rows === null && <p>Cargando evaluación…</p>}
      {rows?.length === 0 && <p>Sin medición de una carpeta vinculada. Analiza este espacio en Archivos.</p>}
      {rows && rows.length > 0 && (
        <ul>
          {rows.map(row => (
            <li key={row.path}>
              {row.path} · {row.state} · {row.eligible ? "Apta según el último análisis" : "Bloqueada"}
              {" · "}{row.reason} {row.risk}
            </li>
          ))}
        </ul>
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
}: {
  client: number;
  record: Job;
  source?: Job;
  openSource: (id: number) => void;
  refresh: () => Promise<void>;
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
            <span>
              {record.current_revision
                ? "Revisión vigente #" + record.current_revision
                : "Encargo original"}
            </span>
            {record.historical_delivery && (
              <span>
                Entrega anterior ·{" "}
                {record.historical_delivery === "verified"
                  ? "Verificada"
                  : "Entregada"}
              </span>
            )}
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
                Abrir enlace · entrega #{latest.id}
              </button>
            )}
          </div>
          {source && <article>
            <h3>Trabajo relacionado</h3>
            <p>{record.relation_kind === "adjustment" ? "Ajuste de" : "Basado en"}{" "}
              <button className="jobtitle" onClick={() => openSource(source.id)}>{source.name} · #{source.id}</button>
              {" · "}{source.day} · {productionLabels[source.production]}
            </p>
            {source.link_id && <button className="secondary" onClick={() => void invoke("open_delivery", {client, job:source.id, id:source.link_id}).catch(e => setError(String(e)))}>Abrir entrega anterior</button>}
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
              {record.retention === "review" && <CleanupReasons client={client} record={record} />}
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
              {!data.deliveries.length && <p>Aún no hay entregas.</p>}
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
              {data.deliveries.map((d) => (
                <article key={d.id}>
                  <strong>
                    Entrega #{d.id} · {d.medium}
                  </strong>
                  <p>
                    {d.date} ·{" "}
                    {d.revision
                      ? "Revisión #" +
                        d.revision +
                        " · " +
                        data.revisions.find((r) => r.id === d.revision)?.title
                      : "Encargo original"}
                  </p>
                  {d.notes && <p>{d.notes}</p>}
                  {d.url && (
                    <div>
                      <p className="path">{d.url}</p>
                      <button
                        className="secondary"
                        onClick={() =>
                          void act(() => command("open_delivery", { id: d.id }))
                        }
                      >
                        Abrir enlace de entrega
                      </button>
                    </div>
                  )}
                  <p>
                    {d.verified_at
                      ? "Verificada manualmente · " +
                        new Date(d.verified_at).toLocaleString("es-MX")
                      : "Entrega realizada · pendiente de verificación manual"}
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
              ))}
            </>
          )}
        </fieldset>
      ) : (
        !error && <p role="status">Cargando ficha…</p>
      )}
    </section>
  );
}
