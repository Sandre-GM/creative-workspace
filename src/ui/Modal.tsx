import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { IconButton } from "./Button";

const widths = {
  compact: "w-cw-modal-compact",
  standard: "w-cw-modal-standard",
  wide: "w-cw-modal-wide",
};

export function Modal({
  open, title, description, size = "standard", canClose = true,
  initialFocus, returnFocus, id, className = "", onRequestClose, footer, children,
}: {
  open: boolean;
  title: string;
  description?: string;
  size?: keyof typeof widths;
  canClose?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  returnFocus?: RefObject<HTMLElement | null>;
  id?: string;
  className?: string;
  onRequestClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    const trigger = document.activeElement;
    element.showModal();
    const target = initialFocus?.current;
    (target && element.contains(target) ? target : heading.current)?.focus({ preventScroll: true });
    return () => {
      element.close();
      const target = returnFocus?.current ?? trigger;
      if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true });
    };
  }, [open, initialFocus, returnFocus]);

  return (
    <dialog
      ref={dialog}
      id={id}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (canClose) onRequestClose();
      }}
      className={`m-auto max-h-[calc(100dvh-32px)] max-w-[calc(100vw-32px)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-cw-xl border border-cw-border-subtle bg-cw-surface-primary text-cw-text-primary shadow-cw-modal open:grid backdrop:bg-cw-overlay-modal ${widths[size]} ${className}`}
    >
      <header className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
        <div className="min-w-0">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="text-cw-section">{title}</h2>
          {description && <p id={descriptionId} className="mt-2 text-cw-text-secondary">{description}</p>}
        </div>
        <IconButton icon={X} label="Cerrar" tooltipAlign="end" disabled={!canClose} onClick={onRequestClose} />
      </header>
      <div className="overflow-auto px-6 pt-1 pb-6">{children}</div>
      {footer && (
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-cw-border-divider px-6 py-4">
          {footer}
        </footer>
      )}
    </dialog>
  );
}
