import type { LucideIcon } from "lucide-react";

export function Icon({ icon: Glyph, size = 20, className = "" }: {
  icon: LucideIcon;
  size?: 16 | 20 | 24;
  className?: string;
}) {
  return (
    <Glyph
      aria-hidden="true"
      focusable="false"
      size={size}
      strokeWidth={1.75}
      className={`shrink-0 ${className}`}
    />
  );
}
