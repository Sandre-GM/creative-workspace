import type { LucideIcon } from "lucide-react";
import type { ComponentPropsWithRef } from "react";
import { LoadingIndicator } from "./Feedback";
import { Icon } from "./Icon";
import { Tooltip } from "./Tooltip";

const variants = {
  primary: "border-transparent bg-cw-brand-primary text-cw-text-inverse enabled:hover:bg-cw-brand-hover enabled:active:bg-cw-brand-active",
  secondary: "border-transparent bg-cw-surface-secondary text-cw-text-primary enabled:hover:bg-cw-surface-selected enabled:active:border-cw-border-control",
  outline: "border-cw-border-control bg-cw-surface-primary text-cw-text-primary enabled:hover:bg-cw-surface-secondary enabled:active:bg-cw-surface-selected",
  ghost: "border-transparent bg-transparent text-cw-text-primary enabled:hover:bg-cw-surface-secondary enabled:active:bg-cw-surface-selected",
  danger: "border-transparent bg-cw-status-danger text-cw-text-inverse enabled:hover:bg-cw-danger-hover enabled:active:bg-cw-danger-active",
};

type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: keyof typeof variants;
  size?: "standard" | "compact";
  loading?: boolean;
  icon?: LucideIcon;
  iconOnly?: boolean;
};

export function Button({
  children, variant = "secondary", size = "standard", loading = false, disabled, className = "",
  type = "button", icon, iconOnly = false, ...props
}: ButtonProps) {
  const dimensions = iconOnly
    ? "size-cw-button-compact shrink-0"
    : `${size === "compact" ? "min-h-cw-button-compact" : "min-h-cw-button"} px-4 py-1`;
  const visual = disabled && !loading
    ? "border-transparent bg-cw-surface-disabled text-cw-text-disabled"
    : variants[variant];
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`relative inline-flex max-w-full cursor-pointer items-center justify-center rounded-cw-full border text-cw-button disabled:cursor-default ${dimensions} ${visual} ${className}`}
    >
      <span className={`inline-flex min-w-0 items-center justify-center gap-2 ${loading ? "opacity-0" : ""}`}>
        {icon && <Icon icon={icon} size={iconOnly ? 20 : 16} />}
        {children}
      </span>
      {loading && <span className="absolute inset-0 grid place-items-center"><LoadingIndicator /></span>}
    </button>
  );
}

type IconButtonProps = Omit<ButtonProps, "children" | "size" | "iconOnly" | "aria-label"> & {
  label: string;
  tooltip?: string;
  tooltipAlign?: "start" | "end";
  icon: LucideIcon;
};

export function IconButton({ label, tooltip = label, tooltipAlign, variant = "ghost", ...props }: IconButtonProps) {
  return (
    <Tooltip text={tooltip} align={tooltipAlign}>
      {(descriptionId) => (
        <Button
          {...props}
          aria-label={label}
          aria-describedby={tooltip === label ? props["aria-describedby"] : [props["aria-describedby"], descriptionId].filter(Boolean).join(" ")}
          variant={variant}
          iconOnly
        />
      )}
    </Tooltip>
  );
}
