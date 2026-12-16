import { forwardRef, type ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "md" | "sm";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-white border border-accent hover:bg-accent-strong hover:border-accent-strong disabled:opacity-50",
  secondary:
    "bg-surface text-ink border border-line-strong hover:bg-paper disabled:opacity-50",
  danger:
    "bg-surface text-danger border border-danger hover:bg-status-major-bg disabled:opacity-50",
  ghost:
    "bg-transparent text-ink border border-transparent hover:bg-paper disabled:opacity-50",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-[44px] md:min-h-[36px] px-3.5 py-2 text-[15px]",
  sm: "min-h-[40px] md:min-h-[30px] px-2.5 py-1 text-[13px]",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className = "", type = "button", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={[
        "inline-flex items-center justify-center gap-2 rounded-control font-semibold leading-tight transition-colors duration-100 cursor-pointer disabled:cursor-not-allowed",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
});
