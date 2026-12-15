import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Plus } from "lucide-react";
import { dailyScope } from "./dailyScope";
import { requestLabels, type RequestKind } from "./JobRequest";
import { JobSourcePicker } from "./JobSourcePicker";
import { Button } from "./ui/Button";
import { FormField, Select, TextArea, TextInput } from "./ui/FormField";
import { LoadingIndicator } from "./ui/Feedback";
import { Modal } from "./ui/Modal";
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
  const formId = useId();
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
    let warnings: string[] | null = null;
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
      warnings = result.warnings;
    } catch (e) {
      setError(String(e));
    } finally {
      try {
        await refresh();
      } finally {
        inFlight.current = false;
        setSaving(false);
        if (warnings) {
          setOpen(false);
          onRegistered(warnings);
        }
      }
    }
  }

  return (
    <>
      <Button ref={trigger} icon={Plus} variant="primary" aria-haspopup="dialog" disabled={disabled} onClick={start}>
        Nuevo encargo
      </Button>
      <Modal open={open} size="compact" title="Nuevo encargo" className="jobCreateDialog"
        canClose={!saving} initialFocus={nameInput} returnFocus={trigger} onRequestClose={cancel}
        footer={
          <>
            {saving && <LoadingIndicator label="Registrando encargo…" />}
            <Button variant="outline" disabled={saving} onClick={cancel}>Cancelar</Button>
            <Button type="submit" form={formId} variant="primary" loading={saving} disabled={!destination}>
              Registrar encargo
            </Button>
          </>
        }>
        {open && (
          <form id={formId} onSubmit={submit}>
            <fieldset disabled={saving} className="grid gap-4">
              <FormField label="Nombre del encargo" required>
                {field => <TextInput {...field} ref={nameInput} maxLength={72} value={name}
                  onChange={event => setName(event.target.value)} />}
              </FormField>
              <details className="rounded-cw-md border border-cw-border-subtle p-3" open={optionsOpen}
                onToggle={event => setOptionsOpen(event.currentTarget.open)}>
                <summary className="cursor-pointer text-cw-label">Opciones de registro · {destinationLabel}</summary>
                <div className="mt-3 grid gap-3">
                  <FormField label="Tipo de solicitud">
                    {field => <Select {...field} value={kind} onChange={event => {
                      setKind(event.target.value as RequestKind);
                      setSource(null);
                    }}>
                      {Object.entries(requestLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Select>}
                  </FormField>
                  <FormField label="Scope del encargo" required>
                    {field => <Select {...field} value={destination} onChange={event => setSelection(event.target.value)}>
                      <option value="" disabled>Elige un scope o registro independiente</option>
                      <option value="independent">Encargo independiente</option>
                      {scopes.map(scope => <option key={scope.id} value={scope.id}>
                        Scope #{scope.id} · {new Date(scope.created).toLocaleDateString("es-MX")}
                        {today.some(item => item.id === scope.id) ? " · Hoy" : ""}
                      </option>)}
                      <option value="new">Crear un scope nuevo</option>
                    </Select>}
                  </FormField>
                  {destination === "new" && (
                    <FormField label="Instrucciones originales del scope">
                      {field => <TextArea {...field} maxLength={100000} value={instructions}
                        onChange={event => setInstructions(event.target.value)} />}
                    </FormField>
                  )}
                </div>
              </details>
              {kind !== "new" && <JobSourcePicker key={kind} jobs={jobs} kind={kind} value={source} onChange={setSource} />}
            </fieldset>
            {error && <p ref={errorNotice} tabIndex={-1} className="mt-3 text-cw-status-danger" role="alert">{error}</p>}
          </form>
        )}
      </Modal>
    </>
  );
}
