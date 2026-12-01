import { useEffect, useId, useRef, useState } from "react";
import { FormField, TextInput } from "./FormField";

type Option = { value: string; label: string };

export function Combobox({
  label, description, error, query, value, options, disabled, onQueryChange, onSelect,
}: {
  label: string;
  description?: string;
  error?: string;
  query: string;
  value: string | null;
  options: readonly Option[];
  disabled?: boolean;
  onQueryChange: (query: string) => void;
  onSelect: (option: Option) => void;
}) {
  const listId = useId();
  const activeOption = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const visible = open && !disabled;
  const activeIndex = options.findIndex((option) => option.value === active);
  const optionId = (index: number) => `${listId}-${index}`;

  useEffect(() => {
    if (visible && activeIndex >= 0) activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [visible, activeIndex]);

  function close() {
    setOpen(false);
    setActive(null);
  }

  function select(option: Option) {
    onSelect(option);
    close();
  }

  return (
    <FormField label={label} description={description} error={error}>
      {(binding) => (
        <div className="relative min-w-0">
          <TextInput
            {...binding}
            disabled={disabled}
            value={query}
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={visible}
            aria-controls={listId}
            aria-activedescendant={visible && activeIndex >= 0 ? optionId(activeIndex) : undefined}
            onClick={() => setOpen(true)}
            onBlur={close}
            onChange={(event) => {
              onQueryChange(event.currentTarget.value);
              setActive(null);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setOpen(true);
                const next = event.key === "ArrowDown"
                  ? Math.min(activeIndex + 1, options.length - 1)
                  : activeIndex < 0 ? options.length - 1 : Math.max(activeIndex - 1, 0);
                setActive(options[next]?.value ?? null);
              } else if (event.key === "Escape" && visible) {
                event.preventDefault();
                close();
              } else if (event.key === "Enter" && visible && activeIndex >= 0) {
                event.preventDefault();
                select(options[activeIndex]);
              }
            }}
          />
          <ul
            id={listId}
            hidden={!visible}
            role="listbox"
            aria-labelledby={`${binding.id}-label`}
            className="absolute inset-x-0 top-full z-10 mt-2 max-h-[min(50dvh,240px)] overflow-auto rounded-cw-md border border-cw-border-subtle bg-cw-surface-primary p-1 shadow-cw-floating"
            onMouseDown={(event) => event.preventDefault()}
          >
            {options.length === 0 && (
              <li role="option" aria-disabled="true" className="px-3 py-2 text-cw-text-secondary">Sin coincidencias.</li>
            )}
            {options.map((option, index) => (
              <li
                key={option.value}
                ref={index === activeIndex ? activeOption : undefined}
                id={optionId(index)}
                role="option"
                aria-selected={option.value === value}
                data-active={index === activeIndex || undefined}
                onClick={() => select(option)}
                className="flex min-h-cw-button-compact cursor-pointer items-center rounded-cw-xs px-3 py-1 text-cw-label hover:bg-cw-surface-secondary aria-selected:font-cw-semibold data-active:bg-cw-surface-selected"
              >
                {option.label}
              </li>
            ))}
          </ul>
          <p role="status" className="sr-only">
            {visible && options.length === 0 ? "Sin coincidencias." : ""}
          </p>
        </div>
      )}
    </FormField>
  );
}
