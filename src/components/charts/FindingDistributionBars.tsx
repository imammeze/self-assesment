import {
  DEFAULT_FINDING_POINTS,
  FINDING_SOURCE_LABELS,
  FINDING_STATUS_LABELS,
  type FindingStatusKey,
} from "@/lib/labels";
import { formatPercent, formatSignedDelta } from "@/lib/format";
import { FindingStatusMark } from "@/components/ui/StatusMark";
import { calculateScoreDelta, type FindingPointsSummary } from "@/modules/scoring";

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
  selfSummary,
  validatedSummary,
}: {
  summary: FindingPointsSummary;
  selfSummary?: FindingPointsSummary;
  validatedSummary?: FindingPointsSummary;
}) {
  if (summary.totalAssessed === 0) {
    return (
      <p className="text-[13px] text-ink-soft">
        Belum ada status temuan awal auditee maupun ketetapan resmi auditor pada
        periode ini.
      </p>
    );
  }

  const maxCount = Math.max(
    1,
    ...ORDERED_STATUSES.map((code) => summary.countsByStatus[code] ?? 0)
  );

  const sourceText =
    summary.source === "MIXED"
      ? `${FINDING_SOURCE_LABELS.MIXED} (${summary.officialCount} validasi auditor, ${summary.selfCount} usulan awal)`
      : summary.source === "NONE"
        ? "Belum ada data"
        : FINDING_SOURCE_LABELS[summary.source];

  const hasPointsComparison =
    Boolean(validatedSummary && validatedSummary.totalAssessed > 0) &&
    Boolean(selfSummary && selfSummary.totalAssessed > 0);
  const pointsPercentageDelta = hasPointsComparison
    ? calculateScoreDelta(
        selfSummary?.pointPercentage ?? null,
        validatedSummary?.pointPercentage ?? null
      )
    : null;

  return (
    <div className="space-y-3">
      <p className="text-[12px] text-ink-soft">
        Sumber status: <strong className="text-ink">{sourceText}</strong>
      </p>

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

      {hasPointsComparison && selfSummary && validatedSummary ? (
        <div className="border-t border-line pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-soft tabular-nums">
          <span>
            Usulan awal auditee:{" "}
            <strong className="text-ink">
              {formatPercent(selfSummary.pointPercentage)}
            </strong>{" "}
            ({selfSummary.totalPoints}/{selfSummary.maxPossiblePoints})
          </span>
          <span>
            Tervalidasi auditor ({validatedSummary.totalAssessed} butir):{" "}
            <strong className="text-ink">
              {formatPercent(validatedSummary.pointPercentage)}
            </strong>{" "}
            ({validatedSummary.totalPoints}/
            {validatedSummary.maxPossiblePoints})
            {pointsPercentageDelta !== null
              ? ` | Selisih ${formatSignedDelta(pointsPercentageDelta)} poin %`
              : ""}
          </span>
        </div>
      ) : null}
    </div>
  );
}
