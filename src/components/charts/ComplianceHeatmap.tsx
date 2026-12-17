"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { formatScore } from "@/lib/format";
import type { HeatmapCell } from "@/modules/reports";

export interface ComplianceHeatmapProps {
  departments: Array<{
    id: string;
    code: string;
    name: string;
    assessmentId: string;
    overallScore: number | null;
  }>;
  categories: Array<{ code: string; name: string }>;
  cells: HeatmapCell[];
  lowestCells: HeatmapCell[];
  accessibleAssessmentIds?: string[];
}

function scoreToCellColors(score: number | null): {
  bg: string;
  fg: string;
  isNa: boolean;
} {
  if (score === null) {
    return { bg: "", fg: "text-ink-soft", isNa: true };
  }
  if (score >= 85) return { bg: "bg-heat-100", fg: "text-white", isNa: false };
  if (score >= 65) return { bg: "bg-heat-75", fg: "text-white", isNa: false };
  if (score >= 40) return { bg: "bg-heat-50", fg: "text-ink", isNa: false };
  if (score >= 15) return { bg: "bg-heat-25", fg: "text-ink", isNa: false };
  return { bg: "bg-heat-0", fg: "text-ink", isNa: false };
}

export function ComplianceHeatmap({
  departments,
  categories,
  cells,
  lowestCells,
  accessibleAssessmentIds,
}: ComplianceHeatmapProps) {
  const router = useRouter();
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  const accessibleSet = accessibleAssessmentIds
    ? new Set(accessibleAssessmentIds)
    : null;
  const canOpenAssessment = (assessmentId: string) =>
    accessibleSet === null || accessibleSet.has(assessmentId);

  const cellMap = new Map<string, HeatmapCell>(
    cells.map((c) => [`${c.departmentId}::${c.categoryCode}`, c])
  );

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el || departments.length === 0 || categories.length === 0) return;

    const chart = echarts.init(el);
    const xLabels = categories.map((c) =>
      c.name.length > 22 ? `${c.name.slice(0, 20)}...` : c.name
    );
    const yLabels = departments.map((d) => d.code);

    const seriesData: Array<{
      value: [number, number, number | string];
      cell: HeatmapCell | undefined;
      itemStyle?: { color?: string };
      label?: { color?: string };
    }> = [];

    departments.forEach((dept, yIdx) => {
      categories.forEach((cat, xIdx) => {
        const cell = cellMap.get(`${dept.id}::${cat.code}`);
        const val = cell?.score ?? null;
        seriesData.push({
          value: [xIdx, yIdx, val === null ? "-" : Number(val.toFixed(2))],
          cell,
          itemStyle:
            val === null
              ? { color: "#FFFFFF" }
              : undefined,
          label: {
            color: val !== null && val >= 65 ? "#FFFFFF" : "#0F1D33",
          },
        });
      });
    });

    chart.setOption({
      animation: false,
      tooltip: {
        position: "top",
        formatter: (params: unknown) => {
          const item = params as { data?: { cell?: HeatmapCell } };
          const c = item.data?.cell;
          if (!c) return "";
          return [
            `<strong>${c.departmentCode} - ${c.departmentName}</strong>`,
            `Kategori: ${c.categoryName}`,
            `Skor: <strong>${formatScore(c.score)}</strong>`,
            `Terjawab: ${c.answeredCount} dari ${c.applicableCount} butir`,
          ].join("<br/>");
        },
      },
      grid: {
        top: 16,
        right: 16,
        bottom: 64,
        left: 72,
      },
      xAxis: {
        type: "category",
        data: xLabels,
        splitArea: { show: false },
        axisLabel: {
          color: "#465468",
          fontSize: 12,
          interval: 0,
          rotate: xLabels.length > 5 ? 18 : 0,
        },
      },
      yAxis: {
        type: "category",
        data: yLabels,
        inverse: true,
        splitArea: { show: false },
        axisLabel: {
          color: "#0F1D33",
          fontWeight: 600,
          fontSize: 12,
        },
      },
      visualMap: {
        min: 0,
        max: 100,
        calculable: false,
        orient: "horizontal",
        left: "center",
        bottom: 4,
        inRange: {
          color: ["#EBF1F9", "#C4D6EE", "#8AB0DF", "#2A63AE", "#033C8B"],
        },
        textStyle: { color: "#465468", fontSize: 12 },
      },
      series: [
        {
          name: "Skor Kepatuhan",
          type: "heatmap",
          data: seriesData,
          label: {
            show: true,
            fontSize: 12,
            fontWeight: 600,
            formatter: (params: unknown) => {
              const p = params as { data?: { cell?: HeatmapCell } };
              const score = p.data?.cell?.score;
              return score === null || score === undefined
                ? "n/a"
                : formatScore(score);
            },
          },
          itemStyle: {
            borderColor: "#D5DDE8",
            borderWidth: 1,
          },
        },
      ],
    });

    chart.on("click", (params: unknown) => {
      const p = params as { data?: { cell?: HeatmapCell } };
      const assessmentId = p.data?.cell?.assessmentId;
      if (assessmentId && canOpenAssessment(assessmentId)) {
        router.push(`/assessments/${assessmentId}`);
      }
    });

    const handleResize = () => chart.resize();
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      chart.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departments, categories, cells]);

  const chartHeight = Math.max(220, departments.length * 46 + 100);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px] items-start">
      <div className="space-y-4 min-w-0">
        <div className="rounded-panel border border-line bg-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-ink">
              {accessibleSet
                ? "Visualisasi Matriks (Apache ECharts, klik sel unit penugasan Anda untuk validasi)"
                : "Visualisasi Matriks (Apache ECharts, klik sel untuk membuka lembar)"}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
              <span>Skala:</span>
              <span className="inline-block rounded-control bg-heat-0 px-1.5 py-0.5 text-ink">
                0
              </span>
              <span className="inline-block rounded-control bg-heat-25 px-1.5 py-0.5 text-ink">
                25
              </span>
              <span className="inline-block rounded-control bg-heat-50 px-1.5 py-0.5 text-ink">
                50
              </span>
              <span className="inline-block rounded-control bg-heat-75 px-1.5 py-0.5 text-white">
                75
              </span>
              <span className="inline-block rounded-control bg-heat-100 px-1.5 py-0.5 text-white">
                100
              </span>
              <span className="inline-block rounded-control border border-line na-hatch px-1.5 py-0.5 text-ink-soft">
                n/a
              </span>
            </div>
          </div>

          <div
            ref={chartContainerRef}
            style={{ height: `${chartHeight}px` }}
            className="w-full"
            aria-label="Grafik heat map kepatuhan departemen per kategori"
          />
        </div>

        <div className="overflow-x-auto rounded-panel border border-line bg-surface">
          <table className="w-full border-collapse text-left text-[13px]">
            <caption className="sr-only">
              Tabel matriks kepatuhan departemen per kategori
            </caption>
            <thead>
              <tr className="border-b border-line bg-paper text-ink-soft">
                <th className="px-3 py-2 font-semibold whitespace-nowrap">
                  Departemen
                </th>
                {categories.map((cat) => (
                  <th key={cat.code} className="px-2.5 py-2 font-semibold">
                    {cat.name}
                  </th>
                ))}
                <th className="px-3 py-2 font-semibold whitespace-nowrap">
                  Rata-rata
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {departments.map((dept) => (
                <tr key={dept.id}>
                  <th
                    scope="row"
                    className="px-3 py-2 font-semibold text-ink whitespace-nowrap"
                  >
                    {canOpenAssessment(dept.assessmentId) ? (
                      <Link
                        href={`/assessments/${dept.assessmentId}`}
                        className="hover:text-accent hover:underline"
                      >
                        {dept.code}
                      </Link>
                    ) : (
                      <span>{dept.code}</span>
                    )}
                  </th>
                  {categories.map((cat) => {
                    const cell = cellMap.get(`${dept.id}::${cat.code}`);
                    const score = cell?.score ?? null;
                    const style = scoreToCellColors(score);
                    const cellClasses = [
                      "block rounded-control px-2 py-1.5 text-center font-semibold tabular-nums",
                      style.isNa
                        ? "border border-line na-hatch text-ink-soft"
                        : `${style.bg} ${style.fg}`,
                    ].join(" ");
                    const title = `${dept.code} - ${cat.name}: ${formatScore(score)} (${cell?.answeredCount ?? 0}/${cell?.applicableCount ?? 0} butir)`;
                    return (
                      <td key={cat.code} className="p-1">
                        {canOpenAssessment(dept.assessmentId) ? (
                          <Link
                            href={`/assessments/${dept.assessmentId}`}
                            title={title}
                            className={`${cellClasses} transition-opacity duration-100 hover:opacity-90`}
                          >
                            {formatScore(score)}
                          </Link>
                        ) : (
                          <span title={title} className={cellClasses}>
                            {formatScore(score)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 font-semibold text-ink tabular-nums whitespace-nowrap">
                    {formatScore(dept.overallScore)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <aside className="rounded-panel border border-line bg-surface p-4 space-y-3">
        <div className="border-b border-line pb-2">
          <h3 className="text-[14px] font-semibold text-ink">
            5 Sel Skor Terendah
          </h3>
          <p className="text-[12px] text-ink-soft">
            Prioritas pendampingan sebelum audit eksternal.
          </p>
        </div>

        {lowestCells.length === 0 ? (
          <p className="text-[13px] text-ink-soft">
            Belum ada kategori yang memiliki jawaban terisi.
          </p>
        ) : (
          <ol className="divide-y divide-line">
            {lowestCells.map((cell) => {
              const inner = (
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-ink tabular-nums">
                      {cell.departmentCode}
                    </span>
                    <span className="block text-[12px] text-ink-soft truncate">
                      {cell.categoryName}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-control border border-line-strong bg-paper px-2 py-0.5 text-[13px] font-semibold text-ink tabular-nums">
                    {formatScore(cell.score)}
                  </span>
                </div>
              );
              return (
                <li
                  key={`${cell.departmentId}-${cell.categoryCode}`}
                  className="py-2"
                >
                  {canOpenAssessment(cell.assessmentId) ? (
                    <Link
                      href={`/assessments/${cell.assessmentId}`}
                      className="block hover:text-accent"
                    >
                      {inner}
                    </Link>
                  ) : (
                    inner
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </aside>
    </div>
  );
}
