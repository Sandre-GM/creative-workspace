import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
export type Client = { id: number; name: string; root: string };
export function Startup({
  children,
}: {
  children: (clients: Client[]) => ReactNode;
}) {
  const [phase, setPhase] = useState("loading");
  const [clients, setClients] = useState<Client[]>([]);
  const [error, setError] = useState("");
  async function start(action: string) {
    setError("");
    setPhase("loading");
    try {
      const next = await invoke<string>("initialize", { action });
      if (next === "ready") setClients(await invoke<Client[]>("clients"));
      setPhase(next);
    } catch (e) {
      setError(String(e));
      setPhase("error");
    }
  }
  useEffect(() => {
    void start("probe");
  }, []);
  if (phase === "ready") return children(clients);
  return (
    <main className="startup">
      <div className="context">Creative Workspace</div>
      <h1>Tus espacios</h1>
      {phase === "loading" ? (
        <p role="status">Preparando y comprobando los datos locales…</p>
      ) : phase === "error" ? (
        <>
          <p role="alert" className="error">
            {error}
          </p>
          <button onClick={() => void start("probe")}>Reintentar</button>
        </>
      ) : (
        <>
          <p>
            {phase === "legacy"
              ? "Encontramos tus espacios anteriores. Guardaremos un respaldo antes de actualizar una copia."
              : "Puedes crear tu primer espacio o recuperar un respaldo de Creative Workspace."}
          </p>
          <div className="actions">
            <button onClick={() => void start("continue")}>
              {phase === "legacy" ? "Continuar con mis espacios" : "Empezar"}
            </button>
            <button className="secondary" onClick={() => void start("restore")}>
              Elegir un respaldo anterior…
            </button>
          </div>
        </>
      )}
    </main>
  );
}
