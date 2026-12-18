import {
  FINDING_SOURCE_LABELS,
  FINDING_STATUS_LABELS,
  SCORE_SOURCE_LABELS,
  type FindingStatusKey,
} from "@/lib/labels";
import { formatScore, formatSignedDelta } from "@/lib/format";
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

function getDeltaTextClass(delta: number | null): string {
  if (delta === null || Math.abs(delta) < 0.005) {
    return "text-ink-soft";
  }
  return delta > 0 ? "text-success-text" : "text-danger";
}

export function AuditeeAssessmentSummaryPanel({
  standardCode,
  standardVersion,
  unitLabel,
  periodLabel,
  summary,
}: AuditeeAssessmentSummaryPanelProps) {
  const selfRadarItems: CategoryComplianceAverage[] = summary.categories.map(
    (cat) => ({
      categoryCode: cat.categoryCode,
      categoryName: cat.categoryName,
      averageScore: cat.selfScore,
      departmentCount: 1,
    })
  );

  const validatedRadarItems: CategoryComplianceAverage[] =
    summary.categories.map((cat) => ({
      categoryCode: cat.categoryCode,
      categoryName: cat.categoryName,
      averageScore: cat.validatedScore,
      departmentCount: 1,
    }));

  const findingSourceText =
    summary.findingSource === "MIXED"
      ? `${summary.officialFindingCount} validasi auditor, ${summary.selfFindingCount} usulan awal`
      : summary.findingSource === "NONE"
        ? "Belum ada status temuan"
        : FINDING_SOURCE_LABELS[summary.findingSource];

  return (
    <div className="rounded-panel border border-line bg-surface p-4 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2.5">
        <div>
          <h3 className="font-serif text-[18px] font-semibold text-ink">
            Hasil & Grafik Kepatuhan {unitLabel}
            {periodLabel ? ` (${periodLabel})` : ""}
          </h3>
          <p className="text-[12px] text-ink-soft">
            Perbandingan nilai kepatuhan sebelum audit (Self) dan setelah
            divalidasi auditor, serta distribusi status temuan unit Anda.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-soft tabular-nums">
          <span>
            Sumber:{" "}
            <strong className="text-ink">
              {summary.scoreSource === "NONE"
                ? "Belum ada skor"
                : SCORE_SOURCE_LABELS[summary.scoreSource]}
            </strong>
          </span>
          <span>
            Tervalidasi auditor:{" "}
            <strong className="text-ink">
              {summary.validatedCount}/{summary.applicableCount} butir
            </strong>
          </span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.75fr)_minmax(360px,1.25fr)_minmax(290px,1fr)] items-start">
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
                      className={`w-20 border-l border-line px-3 py-2 text-center font-semibold ${
                        count > 0 ? row.countClass : "bg-surface text-ink-soft"
                      }`}
                    >
                      {count}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-line bg-paper">
                <td
                  colSpan={2}
                  className="px-3 py-2 text-[11px] leading-snug text-ink-soft"
                >
                  Sumber: <span className="font-semibold text-ink">{findingSourceText}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="overflow-x-auto rounded-control border border-line bg-surface">
          <table className="w-full border-collapse text-[13px] tabular-nums">
            <thead>
              <tr className="border-b border-line bg-paper text-ink">
                <th className="px-3 py-2 text-left font-semibold">
                  {standardCode} ({standardVersion})
                </th>
                <th className="w-24 border-l border-line px-2.5 py-2 text-center font-semibold">
                  Sebelum Audit
                </th>
                <th className="w-28 border-l border-line px-2.5 py-2 text-center font-semibold">
                  Setelah Audit
                </th>
                <th className="w-20 border-l border-line px-2.5 py-2 text-center font-semibold">
                  Selisih
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {summary.categories.map((cat) => (
                <tr key={cat.categoryCode}>
                  <td className="px-3 py-2 font-medium text-ink">
                    {cat.categoryName}
                  </td>
                  <td
                    className={`border-l border-line px-2.5 py-2 text-center font-semibold ${getComplianceScoreCellClass(
                      cat.selfScore
                    )}`}
                  >
                    {formatScore(cat.selfScore)}
                  </td>
                  <td
                    className={`border-l border-line px-2.5 py-2 text-center font-semibold ${getComplianceScoreCellClass(
                      cat.validatedScore
                    )}`}
                  >
                    <div>{formatScore(cat.validatedScore)}</div>
                    <div
                      className={`text-[11px] font-normal ${
                        cat.validatedScore !== null && cat.validatedScore >= 75
                          ? "text-white/85"
                          : "text-ink-soft"
                      }`}
                    >
                      {cat.validatedCount}/{cat.applicableCount}
                    </div>
                  </td>
                  <td
                    className={`border-l border-line px-2.5 py-2 text-center font-semibold ${getDeltaTextClass(
                      cat.delta
                    )}`}
                  >
                    {formatSignedDelta(cat.delta)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line-strong">
                <td className="bg-paper px-3 py-2 font-semibold text-ink">
                  Skor Keseluruhan
                </td>
                <td className="border-l border-line bg-paper px-2.5 py-2 text-center text-[14px] font-bold text-ink">
                  {formatScore(summary.selfOverallScore)}
                </td>
                <td className="border-l border-line bg-navy-deep px-2.5 py-2 text-center text-white">
                  <div className="text-[15px] font-bold">
                    {formatScore(summary.validatedOverallScore)}
                  </div>
                  <div className="text-[11px] font-normal text-white/80">
                    {summary.validatedCount}/{summary.applicableCount} butir
                  </div>
                </td>
                <td
                  className={`border-l border-line bg-paper px-2.5 py-2 text-center text-[13px] font-bold ${getDeltaTextClass(
                    summary.overallDelta
                  )}`}
                >
                  {formatSignedDelta(summary.overallDelta)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <ComplianceRadarChart
          title="% Compliance"
          items={selfRadarItems}
          comparisonItems={validatedRadarItems}
          scaleMode="full"
          showPointLabels={false}
          lineColor="#6e7f96"
          comparisonLineColor="#dc2626"
          splitLineColor="#94a3b8"
          heightClassName="h-[290px]"
        />
      </div>
    </div>
  );
}
