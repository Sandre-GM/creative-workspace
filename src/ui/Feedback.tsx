import { CircleAlert, CircleCheck, CircleHelp, Clock3, Eye, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Icon } from "./Icon";

const statuses = {
  neutral: { color: "text-cw-status-neutral", icon: CircleHelp },
  progress: { color: "text-cw-status-progress", icon: Clock3 },
  review: { color: "text-cw-status-review", icon: Eye },
  warning: { color: "text-cw-status-warning", icon: TriangleAlert },
  success: { color: "text-cw-status-success", icon: CircleCheck },
  danger: { color: "text-cw-status-danger", icon: CircleAlert },
};

type Tone = keyof typeof statuses;

export function StatusIndicator({ tone, children }: { tone: Tone; children: ReactNode }) {
  const { color, icon } = statuses[tone];
  return (
    <span className={`inline-flex items-center gap-2 text-cw-label ${color}`}>
      <Icon icon={icon} size={16} />
      <span>{children}</span>
    </span>
  );
}

export function InlineAlert({ tone = "neutral", title, children, urgent = false }: {
  tone?: Tone;
  title: string;
  children?: ReactNode;
  urgent?: boolean;
}) {
  return (
    <div
      role={urgent ? "alert" : undefined}
      className="grid gap-1 rounded-cw-md border border-cw-border-subtle bg-cw-surface-primary p-3"
    >
      <StatusIndicator tone={tone}>{title}</StatusIndicator>
      {children && <div className="ps-6 text-cw-text-secondary">{children}</div>}
    </div>
  );
}

export function FeedbackMessage({ tone = "neutral", children }: {
  tone?: Tone;
  children?: ReactNode;
}) {
  const { color, icon } = statuses[tone];
  return (
    <div role="status" className={`flex items-start gap-2 text-cw-body ${color}`}>
      {children && <><Icon icon={tone === "neutral" ? Info : icon} size={16} /><span>{children}</span></>}
    </div>
  );
}

export function LoadingIndicator({ label }: { label?: string }) {
  const spinner = <Icon icon={LoaderCircle} size={16} className="motion-safe:animate-spin" />;
  return label ? (
    <span role="status" className="inline-flex items-center gap-2 text-cw-body text-cw-status-progress">
      {spinner}
      {label}
    </span>
  ) : spinner;
}
