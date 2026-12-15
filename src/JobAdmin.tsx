import { useId, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Archive, Pencil, Trash2, Undo2 } from "lucide-react";
import type { Job } from "./JobState";
import { Button } from "./ui/Button";
import { ContextMenu } from "./ui/ContextMenu";
import { InlineAlert } from "./ui/Feedback";
import { FormField, TextArea, TextInput } from "./ui/FormField";
import { Modal } from "./ui/Modal";
export function JobAdmin({
  job,
  client,
  refresh,
  mutationBlocked,
}: {
  job: Job;
  client: number;
  refresh: () => Promise<void>;
  mutationBlocked: boolean;
}) {
  const [edit, setEdit] = useState(false),
    [name, setName] = useState(job.name),
    [priority, setPriority] = useState(""),
    [notes, setNotes] = useState("");
  const [confirm, setConfirm] = useState(false),
    [undo, setUndo] = useState(false);
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [error, setError] = useState("");
  const sending = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const editName = useRef<HTMLInputElement>(null);
  const editForm = useId();
  const editable = job.lifecycle === "current";

  async function save(command: string, args: Record<string, unknown>) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await invoke(command, { client, job: job.id, ...args });
      await refresh();
      setEdit(false);
      setConfirm(false);
      setUndo(args.target === "removed");
      setMsg("Registro actualizado.");
    } catch (e) {
      setError(String(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  function openEditor() {
    setError("");
    setName(job.name);
    setPriority(job.priority?.toString() ?? "");
    setNotes(job.admin_notes);
    setEdit(true);
  }
  function closeDialog() {
    if (sending.current) return;
    setEdit(false);
    setConfirm(false);
    setError("");
  }

  return (
    <div className="recordAdmin grid min-w-0 max-w-[320px] content-start justify-items-start gap-2 min-[950px]:justify-items-end">
      <div className="flex flex-wrap items-center gap-2">
        {editable ? (
          <>
            <Button ref={editButton} icon={Pencil} variant="outline" size="compact" disabled={busy}
              onClick={openEditor}>Editar</Button>
            <ContextMenu label="Más acciones" actions={[
              { id: "archive", label: "Archivar", icon: Archive, disabled: busy || mutationBlocked,
                onSelect: () => void save("retire_job", { target: "archived" }) },
              { id: "trash", label: "Mover a papelera", icon: Trash2, disabled: busy || mutationBlocked,
                onSelect: () => { setError(""); setConfirm(true); } },
            ]} />
          </>
        ) : (
          <Button icon={Undo2} variant="outline" size="compact" loading={busy} disabled={mutationBlocked}
            onClick={() => void save("retire_job", { target: "current" })}>
            {undo ? "Deshacer · Restaurar registro" : "Restaurar registro"}
          </Button>
        )}
      </div>
      <p className="text-cw-caption text-cw-text-secondary">
        {job.priority ? "Prioridad " + job.priority : "Sin prioridad"} ·{" "}
        {editable ? "Vigente" : job.lifecycle === "archived" ? "Archivado" : "Retirado"}
      </p>
      {job.admin_notes && (
        <details className="max-w-full text-cw-caption">
          <summary className="cursor-pointer text-cw-brand-text">Notas administrativas</summary>
          <p className="mt-1 whitespace-pre-wrap">{job.admin_notes}</p>
        </details>
      )}
      {msg && <p role="status" className="text-cw-caption text-cw-status-success">{msg}</p>}
      {error && !edit && !confirm && <InlineAlert tone="danger" title={error} urgent />}
      <Modal open={edit && editable} title="Editar encargo" size="compact" canClose={!busy}
        initialFocus={editName} returnFocus={editButton} onRequestClose={closeDialog}
        footer={
          <>
            <Button variant="outline" disabled={busy} onClick={closeDialog}>Cancelar</Button>
            <Button type="submit" form={editForm} variant="primary" loading={busy}>Guardar registro</Button>
          </>
        }>
        {edit && (
          <form id={editForm} onSubmit={event => {
            event.preventDefault();
            void save("edit_job", { name, priority: priority ? Number(priority) : null, notes });
          }}>
            <fieldset disabled={busy} className="grid gap-3">
              <FormField label="Nombre administrativo" description="La carpeta conserva su nombre físico." required>
                {binding => <TextInput {...binding} ref={editName} maxLength={240} value={name}
                  onChange={event => setName(event.target.value)} />}
              </FormField>
              <FormField label="Prioridad">
                {binding => <TextInput {...binding} type="number" min={1} max={99} value={priority}
                  onChange={event => setPriority(event.target.value)} />}
              </FormField>
              <FormField label="Notas administrativas">
                {binding => <TextArea {...binding} maxLength={4000} rows={4} value={notes}
                  onChange={event => setNotes(event.target.value)} />}
              </FormField>
              {error && <InlineAlert tone="danger" title={error} urgent />}
            </fieldset>
          </form>
        )}
      </Modal>
      <Modal open={confirm && editable} title="Mover a papelera" size="compact" canClose={!busy}
        onRequestClose={closeDialog}
        footer={
          <>
            <Button variant="outline" disabled={busy} onClick={closeDialog}>Cancelar</Button>
            <Button variant="danger" loading={busy} disabled={mutationBlocked} onClick={() => void save("retire_job", { target: "removed" })}>
              Confirmar traslado
            </Button>
          </>
        }>
        <p>¿Mover «{job.name}» a la papelera? Sus scopes, revisiones, entregas y carpetas se conservan. Puedes restaurarlo después.</p>
        {error && <div className="mt-3"><InlineAlert tone="danger" title={error} urgent /></div>}
      </Modal>
    </div>
  );
}
