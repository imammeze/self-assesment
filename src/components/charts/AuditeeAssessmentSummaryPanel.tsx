import {
  FINDING_STATUS_LABELS,
  SCORE_SOURCE_LABELS,
  type FindingStatusKey,
} from "@/lib/labels";
import { formatScore } from "@/lib/format";
import type { AuditeeAssessmentResultSummary } from "@/modules/reports";
import type { CategoryComplianceAverage } from "@/modules/scoring";
import { ComplianceRadarChart } from "./ComplianceRadarChart";

export interface AuditeeAssessmentSummaryPanelProps {
  standardCode: string;
  standardVersion: string;
  unitLabel: string;
  periodLabel?: string;
  summary: AuditeeAssessmentResultSummary;
}

const ORDERED_STATUS_ROWS: Array<{
  code: FindingStatusKey;
  countClass: string;
}> = [
  {
    code: "COMPLIANCE",
    countClass: "bg-status-compliance-bg text-status-compliance-fg",
  },
  {
    code: "OFI",
    countClass: "bg-status-ofi-bg text-status-ofi-fg",
  },
  {
    code: "MINOR_NC",
    countClass: "bg-status-minor-bg text-status-minor-fg",
  },
  {
    code: "MAJOR_NC",
    countClass: "bg-status-major-bg text-status-major-fg",
  },
  {
    code: "NOT_COMPLIANCE",
    countClass: "bg-status-notcompliance-bg text-status-notcompliance-fg",
  },
];

function getComplianceScoreCellClass(score: number | null): string {
  if (score === null) {
    return "bg-paper text-ink-soft";
  }
  if (score >= 75) {
    return "bg-heat-75 text-white";
  }
  if (score >= 65) {
    return "bg-heat-25 text-ink";
  }
  if (score >= 60) {
    return "bg-surface text-ink";
  }
  return "bg-status-major-bg text-status-major-fg";
}

export function AuditeeAssessmentSummaryPanel({
  standardCode,
  standardVersion,
  unitLabel,
  periodLabel,
  summary,
}: AuditeeAssessmentSummaryPanelProps) {
  const radarItems: CategoryComplianceAverage[] = summary.categories.map(
    (cat) => ({
      categoryCode: cat.categoryCode,
      categoryName: cat.categoryName,
      averageScore: cat.score,
      departmentCount: 1,
    })
  );

  return (
    <div className="rounded-panel border border-line bg-surface p-4 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2.5">
        <div>
          <h3 className="font-serif text-[18px] font-semibold text-ink">
            Hasil & Grafik Kepatuhan {unitLabel}
            {periodLabel ? ` (${periodLabel})` : ""}
          </h3>
          <p className="text-[12px] text-ink-soft">
            Ringkasan kategori kepatuhan dan distribusi status temuan unit Anda.
          </p>
        </div>
        <span className="text-[12px] font-semibold text-ink-soft">
          Sumber:{" "}
          <strong className="text-ink">
            {summary.scoreSource === "NONE"
              ? "Belum ada skor"
              : SCORE_SOURCE_LABELS[summary.scoreSource]}
          </strong>
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(300px,1.15fr)_minmax(290px,1.05fr)] items-start">
        <div className="overflow-x-auto rounded-control border border-line bg-surface">
          <table className="w-full border-collapse text-[13px] tabular-nums">
            <thead>
              <tr className="border-b border-line bg-paper text-ink">
                <th colSpan={2} className="px-3 py-2 text-center font-semibold">
                  Finding Score
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ORDERED_STATUS_ROWS.map((row) => {
                const count = summary.findingCounts[row.code] ?? 0;
                return (
                  <tr key={row.code}>
                    <td className="px-3 py-2 font-semibold text-ink">
                      {FINDING_STATUS_LABELS[row.code]}
                    </td>
                    <td
                      className={`w-24 border-l border-line px-3 py-2 text-center font-semibold ${
                        count > 0 ? row.countClass : "bg-surface text-ink-soft"
                      }`}
                    >
                      {count}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto rounded-control border border-line bg-surface">
          <table className="w-full border-collapse text-[13px] tabular-nums">
            <thead>
              <tr className="border-b border-line bg-paper text-ink">
                <th className="px-3 py-2 text-center font-semibold">
                  {standardCode} ({standardVersion}) Audit
                </th>
                <th className="w-32 border-l border-line px-3 py-2 text-center font-semibold">
                  % Compliance
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {summary.categories.map((cat) => (
                <tr key={cat.categoryCode}>
                  <td className="px-3 py-2 text-center font-medium text-ink">
                    {cat.categoryName}
                  </td>
                  <td
                    className={`border-l border-line px-3 py-2 text-center font-semibold ${getComplianceScoreCellClass(
                      cat.score
                    )}`}
                  >
                    {formatScore(cat.score)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line-strong">
                <td className="bg-paper px-3 py-2 text-center font-semibold text-ink">
                  Skor Keseluruhan
                </td>
                <td className="border-l border-line bg-navy-deep px-3 py-2 text-center text-[16px] font-bold text-white">
                  {formatScore(summary.overallScore)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <ComplianceRadarChart
          title="% Compliance"
          items={radarItems}
          scaleMode="full"
          showPointLabels={false}
          lineColor="#dc2626"
          splitLineColor="#94a3b8"
          heightClassName="h-[290px]"
        />
      </div>
    </div>
  );
}
