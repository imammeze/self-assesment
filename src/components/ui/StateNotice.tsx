import type { ReactNode } from "react";
import { AlertIcon } from "@/components/ui/icons";

export type StateNoticeTone = "neutral" | "error" | "loading";

export interface StateNoticeProps {
  title: string;
  description: string;
  action?: ReactNode;
  tone?: StateNoticeTone;
  className?: string;
}

export function StateNotice({
  title,
  description,
  action,
  tone = "neutral",
  className = "",
}: StateNoticeProps) {
  const isError = tone === "error";
  const isLoading = tone === "loading";

  return (
    <div
      role={isError ? "alert" : isLoading ? "status" : undefined}
      className={[
        "rounded-panel border bg-surface px-5 py-6",
        isError ? "border-danger" : "border-line",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex items-start gap-3">
        {isError ? (
          <AlertIcon size={18} className="mt-0.5 shrink-0 text-danger" />
        ) : null}
        <div className="space-y-1.5">
          <p
            className={`text-[15px] font-semibold ${
              isError ? "text-danger" : "text-ink"
            }`}
          >
            {title}
          </p>
          <p className="text-[14px] text-ink-soft max-w-2xl">{description}</p>
          {action ? <div className="pt-2">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}
