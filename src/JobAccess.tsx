import { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Copy, ExternalLink } from "lucide-react";
import { Button } from "./ui/Button";
import { TextInput } from "./ui/FormField";

export function openJobFolder(client: number, job: number) {
  return invoke("open_job", { client, job });
}

export function openDelivery(client: number, job: number, id: number) {
  return invoke("open_delivery", { client, job, id });
}

export type DeliveryReference = {
  id: number;
  revision: number | null;
  url: string | null;
};

export function DeliveryLink({ url, open, styled = false }: { url: string; open: () => void; styled?: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  const urlDetails = useRef<HTMLDetailsElement>(null);
  const [message, setMessage] = useState("");

  async function copy(trigger: HTMLButtonElement) {
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(url);
    } catch {
      const input = field.current;
      if (!input) return;
      if (urlDetails.current) urlDetails.current.open = true;
      input.focus({ preventScroll: true });
      input.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch {
        // The selected URL remains available for manual copying.
      }
      if (!copied) {
        setMessage("Enlace seleccionado. Presiona Ctrl+C para copiarlo.");
        return;
      }
      trigger.focus({ preventScroll: true });
    }
    setMessage("Enlace copiado.");
  }

  if (styled) return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Button icon={ExternalLink} variant="outline" size="compact" onClick={open}>Abrir enlace de entrega</Button>
      <Button icon={Copy} variant="ghost" size="compact" onClick={event => void copy(event.currentTarget)}>Copiar enlace</Button>
      <details ref={urlDetails} className="min-w-0 open:basis-full">
        <summary className="cursor-pointer text-cw-caption text-cw-brand-text">Ver URL</summary>
        <TextInput ref={field} aria-label="URL registrada de la entrega" value={url} readOnly className="mt-1 min-h-cw-button-compact" />
      </details>
      {message && <p role="status" className="basis-full text-cw-caption text-cw-text-secondary">{message}</p>}
    </div>
  );

  return (
    <div className="deliveryLink">
      <input ref={field} aria-label="URL registrada de la entrega" value={url} readOnly />
      <div className="actions">
        <button type="button" className="secondary" onClick={open}>Abrir enlace de entrega</button>
        <button type="button" className="secondary" onClick={(e) => void copy(e.currentTarget)}>Copiar enlace</button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
