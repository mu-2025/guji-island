import type { ComponentProps } from "react";

type ButtonProps = ComponentProps<"button"> & {
  variant?: "primary" | "pale" | "danger";
  wide?: boolean;
};

export function Button({ variant = "primary", wide, className, type = "button", ...props }: ButtonProps) {
  const classes = ["action", wide && "wide", variant !== "primary" && variant, className];
  return <button {...props} type={type} className={classes.filter(Boolean).join(" ")} />;
}
