import {
  DEFAULT_FINDING_POINTS,
  FINDING_STATUS_LABELS,
  type FindingStatusKey,
} from "@/lib/labels";
import { formatPercent } from "@/lib/format";
import { FindingStatusMark } from "@/components/ui/StatusMark";
import type { FindingPointsSummary } from "@/modules/scoring";

const ORDERED_STATUSES: FindingStatusKey[] = [
  "COMPLIANCE",
  "OFI",
  "MINOR_NC",
  "MAJOR_NC",
  "NOT_COMPLIANCE",
];

const BAR_COLOR_CLASS: Record<FindingStatusKey, string> = {
  COMPLIANCE: "bg-status-compliance-fg",
  OFI: "bg-status-ofi-fg",
  MINOR_NC: "bg-status-minor-fg",
  MAJOR_NC: "bg-status-major-fg",
  NOT_COMPLIANCE: "bg-status-notcompliance-bg",
};

// PRD 7.2: Distribusi poin temuan (5/4/3/2/1) disajikan terpisah dari skor jawaban.
export function FindingDistributionBars({
  summary,
}: {
  summary: FindingPointsSummary;
}) {
  if (summary.totalAssessed === 0) {
    return (
      <p className="text-[13px] text-ink-soft">
        Belum ada status temuan yang ditetapkan oleh auditor pada periode ini.
      </p>
    );
  }

  const maxCount = Math.max(
    1,
    ...ORDERED_STATUSES.map((code) => summary.countsByStatus[code] ?? 0)
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] text-ink-soft tabular-nums">
        <span>
          Total butir bertemuan:{" "}
          <strong className="text-ink">{summary.totalAssessed}</strong>
        </span>
        <span>
          Poin temuan:{" "}
          <strong className="text-ink">
            {summary.totalPoints} / {summary.maxPossiblePoints}
          </strong>{" "}
          ({formatPercent(summary.pointPercentage)})
        </span>
      </div>

      <div className="space-y-2">
        {ORDERED_STATUSES.map((code) => {
          const count = summary.countsByStatus[code] ?? 0;
          const widthPercent = Math.round((count / maxCount) * 100);
          return (
            <div
              key={code}
              className="grid grid-cols-[150px_minmax(0,1fr)_44px] items-center gap-3"
            >
              <div>
                <FindingStatusMark
                  code={code}
                  label={FINDING_STATUS_LABELS[code]}
                  point={DEFAULT_FINDING_POINTS[code]}
                />
              </div>
              <div className="h-3.5 w-full rounded-control bg-paper border border-line overflow-hidden">
                <div
                  className={`h-full ${BAR_COLOR_CLASS[code]}`}
                  style={{ width: `${widthPercent}%` }}
                />
              </div>
              <span className="text-right text-[13px] font-semibold text-ink tabular-nums">
                {count}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
