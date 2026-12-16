import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

export interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

export function Field({
  id,
  label,
  hint,
  error,
  required = false,
  children,
  className = "",
}: FieldProps) {
  return (
    <div className={`space-y-1 ${className}`}>
      <label htmlFor={id} className="block text-[13px] font-semibold text-ink">
        {label}
        {required ? (
          <span className="ml-1 text-danger" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-[12px] text-ink-soft">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-[12px] font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const CONTROL_BASE =
  "block w-full rounded-control border bg-surface px-3 py-2 text-[16px] md:text-[15px] text-ink placeholder:text-ink-soft/70 transition-colors duration-100 focus:border-accent focus:outline-none disabled:bg-paper disabled:text-ink-soft";

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }
>(function Input({ hasError = false, className = "", ...props }, ref) {
  return (
    <input
      ref={ref}
      aria-invalid={hasError || undefined}
      className={[
        CONTROL_BASE,
        "min-h-[44px] md:min-h-[38px]",
        hasError ? "border-danger" : "border-line-strong",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }
>(function Textarea({ hasError = false, className = "", ...props }, ref) {
  return (
    <textarea
      ref={ref}
      aria-invalid={hasError || undefined}
      className={[
        CONTROL_BASE,
        "min-h-[88px] resize-y",
        hasError ? "border-danger" : "border-line-strong",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }
>(function Select({ hasError = false, className = "", ...props }, ref) {
  return (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={[
        CONTROL_BASE,
        "min-h-[44px] md:min-h-[38px]",
        hasError ? "border-danger" : "border-line-strong",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
});
