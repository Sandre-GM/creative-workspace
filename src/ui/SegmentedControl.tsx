import { useId } from "react";

type Segment<Value extends string> = { value: Value; label: string; disabled?: boolean };

export function SegmentedControl<Value extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly Segment<Value>[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-cw-full bg-cw-surface-secondary p-1">
        {options.map((option) => (
          <label key={option.value} className="relative inline-flex min-w-0">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              disabled={option.disabled}
              className="peer sr-only"
            />
            <span className="inline-flex min-h-cw-button-compact cursor-pointer items-center rounded-cw-full border border-transparent px-3 text-cw-label peer-checked:border-cw-border-control peer-checked:bg-cw-surface-selected peer-checked:font-cw-semibold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cw-focus-ring peer-disabled:cursor-default peer-disabled:text-cw-text-disabled">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
