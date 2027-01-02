import { usePanelFocus } from "../usePanelFocus";
import { LockKeyhole } from "lucide-react";
import "./switch.css";

import { useSkin, type Skin as SwitchSkin } from "./Skin";
import { IslandFace } from "./IslandFace";

export { SkinProvider as SwitchSkinProvider, defaultSkin as defaultSwitchSkin, type Skin as SwitchSkin } from "./Skin";

type SwitchProps = {
  label: string;
  checked: boolean;
  disabled?: boolean;
  "aria-describedby"?: string;
  onCheckedChange: (checked: boolean) => void;
  skin?: SwitchSkin;
};

export function Switch({ label, checked, onCheckedChange, skin, ...props }: SwitchProps) {
  const inherited = useSkin();
  const appearance = skin ?? inherited;
  const ref = usePanelFocus();
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      className="switch"
      data-skin={appearance}
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
    >
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb">
          {props.disabled ? <LockKeyhole size={12} /> : appearance === "companion" && <IslandFace awake={checked} />}
        </span>
      </span>
    </button>
  );
}
