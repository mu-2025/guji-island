type SwitchProps = {
  label: string;
  checked: boolean;
  disabled?: boolean;
  "aria-describedby"?: string;
  onCheckedChange: (checked: boolean) => void;
};

export function Switch({ label, checked, onCheckedChange, ...props }: SwitchProps) {
  return (
    <button
      {...props}
      type="button"
      className="switch"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
    >
      <span aria-hidden="true"><i /></span>
    </button>
  );
}
