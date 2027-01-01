import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function Btn({
  icon: Icon,
  label,
  fire,
  cls = "",
  off = false,
  children,
  pressed,
  tip,
  size = 20,
  panel,
}: {
  icon: LucideIcon;
  label: string;
  fire: () => void;
  cls?: string;
  off?: boolean;
  children?: ReactNode;
  pressed?: boolean;
  tip?: string;
  size?: number;
  panel?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-panel={panel}
      data-tip={tip || label}
      className={"tool " + cls}
      disabled={off}
      onClick={fire}
      aria-pressed={pressed}
    >
      <Icon size={size} aria-hidden />
      {children}
    </button>
  );
}
