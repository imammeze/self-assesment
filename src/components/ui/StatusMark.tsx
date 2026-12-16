import {
  DEFAULT_FINDING_POINTS,
  FINDING_STATUS_LABELS,
  type FindingStatusKey,
} from "@/lib/labels";

const FINDING_STYLE_MAP: Record<FindingStatusKey, string> = {
  COMPLIANCE:
    "bg-status-compliance-bg text-status-compliance-fg border-status-compliance-fg/40",
  OFI: "bg-status-ofi-bg text-status-ofi-fg border-status-ofi-fg/40",
  MINOR_NC: "bg-status-minor-bg text-status-minor-fg border-status-minor-fg/40",
  MAJOR_NC: "bg-status-major-bg text-status-major-fg border-status-major-fg/40",
  NOT_COMPLIANCE:
    "bg-status-notcompliance-bg text-status-notcompliance-fg border-status-notcompliance-bg",
};

export interface FindingStatusMarkProps {
  code: FindingStatusKey;
  label?: string;
  point?: number;
  className?: string;
}

export function FindingStatusMark({
  code,
  label,
  point,
  className = "",
}: FindingStatusMarkProps) {
  const displayLabel = label ?? FINDING_STATUS_LABELS[code];
  const displayPoint = point ?? DEFAULT_FINDING_POINTS[code];

  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-control border px-2 py-0.5 text-[13px] font-semibold leading-tight tabular-nums whitespace-nowrap",
        FINDING_STYLE_MAP[code],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span>{displayLabel}</span>
      <span aria-label={`Poin ${displayPoint}`}>{displayPoint}</span>
    </span>
  );
}

export interface NeutralMarkProps {
  children: React.ReactNode;
  emphasized?: boolean;
  className?: string;
}

// DESIGN.md 3.2: Status non-temuan memakai penanda netral bergaris agar tidak tertukar dengan status temuan.
export function NeutralMark({
  children,
  emphasized = false,
  className = "",
}: NeutralMarkProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1 rounded-control border px-2 py-0.5 text-[13px] font-semibold leading-tight whitespace-nowrap",
        emphasized
          ? "border-accent bg-heat-0 text-accent"
          : "border-line-strong bg-surface text-ink",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </span>
  );
}
