import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { dailyScope } from "./dailyScope";
import { SourcePicker, requestLabels, type RequestKind } from "./JobRequest";
import type { Job } from "./JobState";
import type { Scope } from "./Scopes";

export function JobCreate({
  client, jobs, scopes, disabled, refresh, onRegistered,
}: {
  client: number;
  jobs: Job[];
  scopes: Scope[];
  disabled: boolean;
  refresh: () => Promise<void>;
  onRegistered: (warnings: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<RequestKind>("new");
  const [source, setSource] = useState<number | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const [instructions, setInstructions] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => new Date());
  const preferredScope = useRef<string | null>(null);
  const token = useRef("");
  const inFlight = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const errorNotice = useRef<HTMLParagraphElement>(null);
  const { today, suggested } = dailyScope(scopes, now);
  const destination = selection ?? suggested;
  const destinationLabel = destination === "independent"
    ? "Encargo independiente"
    : destination === "new"
      ? "Crear un scope nuevo"
      : destination ? `Scope #${destination}` : "Elige un destino";

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, [open]);

  useLayoutEffect(() => {
    if (open) {
      dialog.current?.showModal();
      nameInput.current?.focus();
    } else if (dialog.current?.open) {
      dialog.current.close();
      trigger.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useLayoutEffect(() => {
    if (error && !saving) errorNotice.current?.focus();
  }, [error, saving]);

  function start() {
    const date = new Date();
    setNow(date);
    setName("");
    setKind("new");
    setSource(null);
    setSelection(preferredScope.current);
    setInstructions("");
    setError("");
    setOptionsOpen(!(preferredScope.current ?? dailyScope(scopes, date).suggested));
    token.current = crypto.randomUUID();
    setOpen(true);
  }

  function cancel() {
    if (!inFlight.current) setOpen(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !destination || (kind !== "new" && source === null)) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    let registered = false;
    try {
      const result = destination === "new"
        ? await invoke<{ warnings: string[] }>("save_scope", {
            client,
            token: token.current,
            original: instructions,
            items: [{ title: name, kind, job: source, priority: null, folder: true }],
          })
        : await invoke<{ warnings: string[] }>("new_scope_job", {
            client,
            scope: destination === "independent" ? null : Number(destination),
            input: {
              name,
              token: token.current,
              folder: true,
              relation: kind === "new" ? null : { kind, source },
            },
          });
      preferredScope.current = destination === "new" ? null : selection;
      onRegistered(result.warnings);
      registered = true;
    } catch (e) {
      setError(String(e));
    } finally {
      try {
        await refresh();
      } finally {
        inFlight.current = false;
        setSaving(false);
        if (registered) setOpen(false);
      }
    }
  }

  return (
    <>
      <button ref={trigger} type="button" aria-haspopup="dialog" disabled={disabled} onClick={start}>
        Nuevo encargo
      </button>
      <dialog
        ref={dialog}
        className="jobCreateDialog"
        aria-labelledby="job-create-title"
        onCancel={(event) => {
          event.preventDefault();
          cancel();
        }}
      >
        {open && (
          <>
            <h2 id="job-create-title">Nuevo encargo</h2>
            <form onSubmit={submit}>
              <fieldset disabled={saving}>
                <label>
                  Nombre del encargo
                  <input
                    ref={nameInput}
                    required
                    maxLength={72}
                    value={name}
                    placeholder="Cartel de temporada"
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <details open={optionsOpen} onToggle={(event) => setOptionsOpen(event.currentTarget.open)}>
                  <summary>Opciones de registro · {destinationLabel}</summary>
                  <label>
                    Tipo de solicitud
                    <select value={kind} onChange={(event) => {
                      setKind(event.target.value as RequestKind);
                      setSource(null);
                    }}>
                      {Object.entries(requestLabels).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Scope del encargo
                    <select required value={destination} onChange={(event) => setSelection(event.target.value)}>
                      <option value="" disabled>Elige un scope o registro independiente</option>
                      <option value="independent">Encargo independiente</option>
                      {scopes.map((scope) => (
                        <option key={scope.id} value={scope.id}>
                          Scope #{scope.id} · {new Date(scope.created).toLocaleDateString("es-MX")}
                          {today.some((item) => item.id === scope.id) ? " · Hoy" : ""}
                        </option>
                      ))}
                      <option value="new">Crear un scope nuevo</option>
                    </select>
                  </label>
                  {destination === "new" && (
                    <label>
                      Instrucciones originales del scope
                      <textarea
                        maxLength={100000}
                        value={instructions}
                        onChange={(event) => setInstructions(event.target.value)}
                      />
                    </label>
                  )}
                </details>
                {kind !== "new" && <SourcePicker key={kind} jobs={jobs} kind={kind} value={source} onChange={setSource} />}
                <div className="actions">
                  <button type="submit" disabled={!destination}>Registrar encargo</button>
                  <button type="button" className="secondary" onClick={cancel}>Cancelar</button>
                </div>
              </fieldset>
              {saving && <p role="status">Registrando encargo…</p>}
              {error && <p ref={errorNotice} tabIndex={-1} className="error" role="alert">{error}</p>}
            </form>
          </>
        )}
      </dialog>
    </>
  );
}
