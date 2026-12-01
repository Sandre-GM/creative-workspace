import { useEffect, useId, useState, type ReactNode } from "react";

export function Tooltip({ text, align = "start", children }: {
  text: string;
  align?: "start" | "end";
  children: (descriptionId: string) => ReactNode;
}) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const visible = (hovered || focused) && !dismissed;

  useEffect(() => {
    if (!visible) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setDismissed(true);
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [visible]);

  return (
    <span
      className="relative inline-flex"
      onPointerEnter={(event) => {
        if (event.pointerType === "touch") return;
        setHovered(true);
        setDismissed(false);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocus={(event) => {
        setFocused(event.target.matches(":focus-visible"));
        setDismissed(false);
      }}
      onBlur={() => setFocused(false)}
    >
      {children(id)}
      <span
        id={id}
        role="tooltip"
        hidden={!visible}
        className={`absolute top-full z-20 w-max max-w-[min(240px,calc(100vw-32px))] pt-2 ${align === "end" ? "end-0" : "start-0"}`}
      >
        <span className="block rounded-cw-sm border border-cw-border-subtle bg-cw-surface-primary px-2 py-1 text-cw-caption text-cw-text-primary shadow-cw-floating">
          {text}
        </span>
      </span>
    </span>
  );
}
