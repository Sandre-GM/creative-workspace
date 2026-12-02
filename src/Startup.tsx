import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BriefcaseBusiness } from "lucide-react";
import { Button } from "./ui/Button";
import { InlineAlert, LoadingIndicator } from "./ui/Feedback";
import { Icon } from "./ui/Icon";
export type Client = { id: number; name: string; root: string };
export function Startup({
  children, laboratory,
}: {
  children: (clients: Client[]) => ReactNode;
  laboratory: boolean;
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
    <main className="cw-ui grid h-dvh place-items-center overflow-auto p-6">
      <div className="grid w-full max-w-cw-modal-standard gap-4 rounded-cw-lg border border-cw-border-subtle bg-cw-surface-primary p-6">
      <p className="flex items-center gap-2 text-cw-label"><Icon icon={BriefcaseBusiness} className="text-cw-brand-text" />Creative Workspace</p>
      <h1 className="text-cw-page">Tus espacios</h1>
      {phase === "loading" ? (
        <LoadingIndicator label="Preparando y comprobando los datos locales…" />
      ) : phase === "error" ? (
        <>
          <InlineAlert tone="danger" title={error} urgent />
          <div><Button variant="primary" onClick={() => void start("probe")}>Reintentar</Button></div>
        </>
      ) : (
        <>
          <p className="text-cw-text-secondary">
            {phase === "legacy"
              ? "Encontramos tus espacios anteriores. Guardaremos un respaldo antes de actualizar una copia."
              : laboratory ? "Puedes crear tu primer espacio o recuperar un respaldo de Creative Workspace."
                : "Crea tu primer espacio para organizar encargos y entregas."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void start("continue")}>
              {phase === "legacy" ? "Continuar con mis espacios" : "Empezar"}
            </Button>
            {laboratory && <Button variant="outline" onClick={() => void start("restore")}>
              Elegir un respaldo anterior…
            </Button>}
          </div>
        </>
      )}
      </div>
    </main>
  );
}
