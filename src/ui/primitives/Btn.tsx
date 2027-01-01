import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useSkin } from "./Skin";
import { WorldIcon, type WorldTool } from "./WorldIcon";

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
  tool,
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
  tool?: WorldTool;
}) {
  const skin = useSkin();
  return (
    <button
      type="button"
      aria-label={label}
      data-panel={panel}
      data-skin={tool && skin}
      data-tip={tip || label}
      className={"tool " + (tool ?? cls)}
      disabled={off}
      onClick={fire}
      aria-pressed={pressed}
    >
      {tool && skin === "companion" && !(tool === "edit-canvas" && pressed)
        ? <WorldIcon tool={tool} />
        : <Icon size={size} aria-hidden />}
      {children}
    </button>
  );
}
