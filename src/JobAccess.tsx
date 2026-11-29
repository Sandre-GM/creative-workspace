import { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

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

export function DeliveryLink({ url, open }: { url: string; open: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  async function copy(trigger: HTMLButtonElement) {
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(url);
    } catch {
      const input = field.current;
      if (!input) return;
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
