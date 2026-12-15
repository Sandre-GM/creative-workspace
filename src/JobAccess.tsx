import { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ClipboardCopy, Copy, ExternalLink, FolderOpen } from "lucide-react";
import { Button, IconButton } from "./ui/Button";
import { TextInput } from "./ui/FormField";
import { useToast } from "./ui/Toast";
import { Tooltip } from "./ui/Tooltip";

type FolderTarget =
  | { kind: "job"; job: number }
  | { kind: "revision"; job: number; id: number }
  | { kind: "inventory"; id: number };

function openFolder(client: number, target: FolderTarget) {
  switch (target.kind) {
    case "job": return invoke("open_job", { client, job: target.job });
    case "revision": return invoke("open_revision", { client, job: target.job, id: target.id });
    case "inventory": return invoke("storage_open", { client, id: target.id });
  }
}

export function useOpenDelivery() {
  const notify = useToast();
  return async (client: number, job: number, id: number) => {
    try {
      await invoke("open_delivery", { client, job, id });
    } catch (reason) {
      notify("error", `No se pudo abrir el enlace de entrega. ${String(reason)}`);
    }
  };
}

async function writeClipboard(text: string, focus: HTMLElement, suppliedField?: () => HTMLInputElement | null) {
  try {
    if (!navigator.clipboard) throw new Error();
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Keep the link selected for manual copying if the older web API also fails.
    const existing = suppliedField?.();
    const field = existing ?? document.createElement("textarea");
    if (!existing) {
      field.value = text;
      field.readOnly = true;
      field.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none";
      (focus.closest("dialog[open]") ?? document.body).append(field);
    }
    field.focus({ preventScroll: true });
    field.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      // A denied copy leaves the visible link field selected.
    } finally {
      if (!existing) field.remove();
      if (copied || !existing) focus.focus({ preventScroll: true });
    }
    return copied;
  }
}

export function FolderActions({ client, target, observation, label = "Abrir carpeta", iconOnly = false,
  size = "compact", variant = "secondary", onUnavailable, adaptive = false }: {
  client: number;
  target: FolderTarget;
  observation: string | null;
  label?: string;
  iconOnly?: boolean;
  size?: "standard" | "compact";
  variant?: "secondary" | "outline";
  onUnavailable?: () => void;
  adaptive?: boolean;
}) {
  const notify = useToast();
  const snapshot = JSON.stringify([client, target, observation]);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const pending = useRef(false);
  if (unavailable === snapshot) return null;

  async function open() {
    try {
      await openFolder(client, target);
    } catch (reason) {
      notify("error", `No se pudo abrir la carpeta. ${String(reason)}`);
    }
  }

  async function copy(trigger: HTMLButtonElement) {
    if (pending.current) return;
    pending.current = true;
    setCopying(true);
    try {
      let path: string;
      try {
        path = await invoke<string>("folder_path", { client, target });
      } catch (reason) {
        setUnavailable(snapshot);
        onUnavailable?.();
        notify("error", `No se pudo comprobar la carpeta registrada. ${String(reason)}`);
        return;
      }
      if (await writeClipboard(path, trigger)) {
        notify("success", "Ruta copiada al portapapeles.");
      } else {
        notify("error", "No se pudo copiar la ruta al portapapeles.");
      }
    } finally {
      pending.current = false;
      setCopying(false);
    }
  }

  return <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
    {adaptive
      ? <Tooltip text={label} align="end">{() =>
          <Button icon={FolderOpen} variant={variant} size={size} aria-label={label}
            className="compact-folder-open" onClick={() => void open()}>
            <span className="compact-action-label">{label}</span>
          </Button>
        }</Tooltip>
      : iconOnly
      ? <IconButton icon={FolderOpen} label={label} tooltipAlign="end" onClick={() => void open()} />
      : <Button icon={FolderOpen} variant={variant} size={size} onClick={() => void open()}>{label}</Button>}
    <IconButton icon={ClipboardCopy} label="Copiar ruta de la carpeta" tooltipAlign="end" aria-disabled={copying}
      onClick={event => void copy(event.currentTarget)} />
  </div>;
}

export type DeliveryReference = {
  id: number;
  revision: number | null;
  url: string | null;
};

export function DeliveryLink({ url, open, styled = false }: { url: string; open: () => void; styled?: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  const urlDetails = useRef<HTMLDetailsElement>(null);
  const notify = useToast();

  async function copy(trigger: HTMLButtonElement) {
    const copied = await writeClipboard(url, trigger, () => {
      if (urlDetails.current) urlDetails.current.open = true;
      return field.current;
    });
    if (copied) notify("success", "Enlace copiado.");
    else notify("info", "Enlace seleccionado. Presiona Ctrl+C para copiarlo.");
  }

  if (styled) return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Button icon={ExternalLink} variant="outline" size="compact" onClick={open}>Abrir enlace de entrega</Button>
      <Button icon={Copy} variant="ghost" size="compact" onClick={event => void copy(event.currentTarget)}>Copiar enlace</Button>
      <details ref={urlDetails} className="min-w-0 open:basis-full">
        <summary className="cursor-pointer text-cw-caption text-cw-brand-text">Ver URL</summary>
        <TextInput ref={field} aria-label="URL registrada de la entrega" value={url} readOnly className="mt-1 min-h-cw-button-compact" />
      </details>
    </div>
  );

  return (
    <div className="deliveryLink">
      <input ref={field} aria-label="URL registrada de la entrega" value={url} readOnly />
      <div className="actions">
        <button type="button" className="secondary" onClick={open}>Abrir enlace de entrega</button>
        <button type="button" className="secondary" onClick={(e) => void copy(e.currentTarget)}>Copiar enlace</button>
      </div>
    </div>
  );
}
