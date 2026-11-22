import { useEffect, useState } from "react";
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
  refresh,
}: {
  client: number;
  record: Job;
  refresh: () => Promise<void>;
}) {
  const job = record.id;
  const [tab, setTab] = useState("Revisiones");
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
  const [title, setTitle] = useState("");
  const [choose, setChoose] = useState(false);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [evidence, setEvidence] = useState("");
  const load = () =>
    invoke<Detail>("job_detail", { client, job }).then(setData);
  useEffect(() => {
    document.getElementById("detail-title")?.focus();
    let current = true;
    async function open() {
      setChecking(true);
      try {
        await invoke("check_folder", { client, job });
        if (current) await Promise.all([load(), refresh()]);
      } catch (e) {
        if (current) setError(String(e));
      } finally {
        if (current) setChecking(false);
      }
    }
    void open();
    return () => {
      current = false;
    };
  }, [client, job]);
  async function act(task: () => Promise<unknown>, success = "") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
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
          <button className="secondary" onClick={() => void act(() => load())}>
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
          <div
            className="actions tabs"
            role="group"
            aria-label="Secciones del encargo"
          >
            {["Revisiones", "Entregas", "Archivos"].map((t) => (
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
                {t === "Revisiones"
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
          {tab === "Revisiones" && (
            <>
              <div className="actions">
                <button
                  aria-expanded={form === "revision"}
                  onClick={() => setForm(form ? "" : "revision")}
                >
                  {form ? "Cerrar formulario" : "Nueva revisión"}
                </button>
              </div>
              {!data.revisions.length && <p>Aún no hay revisiones.</p>}
              {form === "revision" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(async () => {
                      const id = await command("add_revision", {
                        title,
                        choose,
                      });
                      if (id) {
                        setTitle("");
                        setChoose(false);
                        setRevision(String(id));
                        setForm("");
                        setMessage("Revisión registrada.");
                      }
                    });
                  }}
                >
                  <label>
                    Nueva revisión
                    <input
                      required
                      maxLength={240}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={choose}
                      onChange={(e) => setChoose(e.target.checked)}
                    />{" "}
                    Vincular una carpeta existente de este cliente
                  </label>
                  <button>Registrar revisión</button>
                </form>
              )}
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
                  <label>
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
