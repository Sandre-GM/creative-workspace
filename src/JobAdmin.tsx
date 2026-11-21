import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Job } from "./JobState";
export function JobAdmin({
  job,
  client,
  refresh,
}: {
  job: Job;
  client: number;
  refresh: () => Promise<void>;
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
  async function save(command: string, args: Record<string, unknown>) {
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
      setBusy(false);
    }
  }
  return (
    <div className="recordAdmin">
      <fieldset disabled={busy}>
        <p>
          {job.priority ? "Prioridad " + job.priority : "Sin prioridad"} ·{" "}
          {job.lifecycle === "current"
            ? "Vigente"
            : job.lifecycle === "archived"
              ? "Archivado"
              : "Retirado"}
        </p>
        {job.admin_notes && <p>{job.admin_notes}</p>}
        {job.lifecycle === "current" ? (
          <div className="actions">
            <button
              className="secondary"
              onClick={() => {
                setName(job.name);
                setPriority(job.priority?.toString() ?? "");
                setNotes(job.admin_notes);
                setEdit(!edit);
              }}
            >
              {edit ? "Cancelar edición" : "✎ Editar"}
            </button>
            <details>
              <summary>Más acciones</summary>
              <button
                className="secondary"
                onClick={() => void save("retire_job", { target: "archived" })}
              >
                Archivar
              </button>
              <button className="secondary" onClick={() => setConfirm(true)}>
                Mover a papelera
              </button>
            </details>
          </div>
        ) : (
          <button
            onClick={() => void save("retire_job", { target: "current" })}
          >
            {undo ? "Deshacer · Restaurar registro" : "Restaurar registro"}
          </button>
        )}
        {confirm && job.lifecycle === "current" && (
          <div role="group" aria-label="Confirmar traslado a papelera">
            <p>
              ¿Mover «{job.name}» a la papelera? Sus scopes, revisiones,
              entregas y carpetas se conservan. Puedes restaurarlo después.
            </p>
            <button
              onClick={() => void save("retire_job", { target: "removed" })}
            >
              Confirmar traslado
            </button>{" "}
            <button className="secondary" onClick={() => setConfirm(false)}>
              Cancelar
            </button>
          </div>
        )}
        {edit && job.lifecycle === "current" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save("edit_job", {
                name,
                priority: priority ? Number(priority) : null,
                notes,
              });
            }}
          >
            <label>
              Nombre administrativo
              <input
                required
                maxLength={240}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <small>La carpeta conserva su nombre físico.</small>
            <label>
              Prioridad
              <input
                type="number"
                min="1"
                max="99"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              />
            </label>
            <label>
              Notas administrativas
              <textarea
                maxLength={4000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <button>Guardar registro</button>
          </form>
        )}
      </fieldset>
      {msg && <p role="status">{msg}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
