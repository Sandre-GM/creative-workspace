import { Ellipsis, type LucideIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { IconButton } from "./Button";
import { Icon } from "./Icon";

type MenuAction = {
  id: string;
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
  onSelect: () => void;
};

export function ContextMenu({ label, actions }: { label: string; actions: readonly MenuAction[] }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const initialItem = useRef<"first" | "last">("first");
  const [open, setOpen] = useState(false);

  function items() {
    return Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
  }

  function dismiss() {
    menu.current?.hidePopover();
    trigger.current?.focus();
  }

  return (
    <>
      <IconButton
        ref={trigger}
        icon={Ellipsis}
        label={label}
        disabled={actions.length === 0}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
        onKeyDown={(event) => {
          if (open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          event.preventDefault();
          initialItem.current = event.key === "ArrowUp" ? "last" : "first";
          event.currentTarget.click();
        }}
      />
      <div
        id={id}
        ref={menu}
        popover="auto"
        role="menu"
        aria-label={label}
        onToggle={(event) => {
          const visible = event.newState === "open";
          setOpen(visible);
          if (!visible) return;
          const list = items();
          (initialItem.current === "last" ? list.at(-1) : list[0])?.focus();
          initialItem.current = "first";
        }}
        onKeyDown={(event) => {
          const list = items();
          const index = list.findIndex((item) => item === document.activeElement);
          const next = {
            ArrowDown: (index + 1) % list.length,
            ArrowUp: (index - 1 + list.length) % list.length,
            Home: 0,
            End: list.length - 1,
          }[event.key];
          if (next !== undefined) {
            event.preventDefault();
            list[next]?.focus();
          } else if (event.key === "Escape" || event.key === "Tab") {
            if (event.key === "Escape") event.preventDefault();
            dismiss();
          }
        }}
        className="cw-menu max-h-[min(50dvh,320px)] max-w-[calc(100vw-32px)] min-w-[160px] overflow-auto rounded-cw-md border border-cw-border-subtle bg-cw-surface-primary p-1 text-cw-text-primary shadow-cw-floating"
      >
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-disabled={action.disabled || undefined}
            onClick={() => {
              if (action.disabled) return;
              dismiss();
              action.onSelect();
            }}
            className="flex min-h-cw-button-compact w-full cursor-pointer items-center gap-2 rounded-cw-xs px-3 py-1 text-start text-cw-label focus-visible:-outline-offset-2 hover:bg-cw-surface-secondary aria-disabled:cursor-default aria-disabled:text-cw-text-secondary"
          >
            {action.icon && <Icon icon={action.icon} size={16} />}
            {action.label}
          </button>
        ))}
      </div>
    </>
  );
}
