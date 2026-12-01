import { Check, Minus } from "lucide-react";
import { useId, type ComponentPropsWithRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Icon } from "./Icon";

type FieldBinding = {
  id: string;
  required?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
};

export function FormField({ id, label, description, error, required, children }: {
  id?: string;
  label: ReactNode;
  description?: string;
  error?: string;
  required?: boolean;
  children: (binding: FieldBinding) => ReactNode;
}) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const helpId = description ? `${controlId}-help` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(" ");
  return (
    <div className="grid min-w-0 content-start gap-1">
      <label id={`${controlId}-label`} htmlFor={controlId} className="text-cw-label">{label}</label>
      {children({
        id: controlId,
        required,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {description && <p id={helpId} className="text-cw-caption text-cw-text-secondary">{description}</p>}
      {error && <p id={errorId} className="text-cw-caption text-cw-status-danger">{error}</p>}
    </div>
  );
}

const fieldStyle = "block min-h-cw-field w-full min-w-0 rounded-cw-md border border-cw-border-control bg-cw-surface-primary px-3 py-2 text-cw-body text-cw-text-primary placeholder:text-cw-text-secondary aria-invalid:border-cw-status-danger disabled:border-cw-border-subtle disabled:bg-cw-surface-disabled disabled:text-cw-text-disabled";

type TextInputProps = Omit<ComponentPropsWithRef<"input">, "type"> & {
  type?: "text" | "search" | "number" | "date" | "url";
};

export function TextInput({ type = "text", className = "", ...props }: TextInputProps) {
  return <input {...props} type={type} className={`${fieldStyle} ${className}`} />;
}

export function TextArea({ className = "", ...props }: ComponentPropsWithRef<"textarea">) {
  return <textarea {...props} className={`${fieldStyle} resize-y ${className}`} />;
}

export function Select({ className = "", ...props }: ComponentPropsWithRef<"select">) {
  return <select {...props} className={`${fieldStyle} ${className}`} />;
}

type SelectionProps = Omit<ComponentPropsWithoutRef<"input">, "type" | "children" | "className"> & {
  children: ReactNode;
};

const selectionLabel = "inline-flex min-h-cw-button-compact items-center gap-2 text-cw-label has-disabled:text-cw-text-disabled";
const selectionInput = "peer size-4 shrink-0 appearance-none border border-cw-border-control bg-cw-surface-primary disabled:border-cw-border-subtle disabled:bg-cw-surface-disabled forced-colors:appearance-auto";

export function Checkbox({ children, indeterminate = false, ...props }: SelectionProps & { indeterminate?: boolean }) {
  return (
    <label className={selectionLabel}>
      <span className="relative grid shrink-0 place-items-center">
        <input
          {...props}
          ref={(node) => { if (node) node.indeterminate = indeterminate; }}
          type="checkbox"
          className={`${selectionInput} rounded-cw-xs enabled:checked:border-cw-brand-primary enabled:checked:bg-cw-brand-primary enabled:indeterminate:border-cw-brand-primary enabled:indeterminate:bg-cw-brand-primary`}
        />
        <span className="pointer-events-none absolute hidden text-cw-text-inverse peer-checked:block peer-indeterminate:block peer-disabled:text-cw-text-disabled forced-colors:hidden">
          <Icon icon={indeterminate ? Minus : Check} size={16} />
        </span>
      </span>
      {children}
    </label>
  );
}

export function Radio({ children, ...props }: SelectionProps) {
  return (
    <label className={selectionLabel}>
      <span className="relative grid shrink-0 place-items-center">
        <input
          {...props}
          type="radio"
          className={`${selectionInput} rounded-cw-full enabled:checked:border-cw-brand-primary`}
        />
        <span className="pointer-events-none absolute hidden size-2 rounded-cw-full bg-cw-brand-primary peer-checked:block peer-disabled:bg-cw-text-disabled forced-colors:hidden" />
      </span>
      {children}
    </label>
  );
}
