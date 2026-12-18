"use client";

import { useEffect, useMemo, useRef } from "react";
import * as echarts from "echarts";
import { formatScore, formatSignedDelta } from "@/lib/format";
import {
  calculateScoreDelta,
  type CategoryComplianceAverage,
} from "@/modules/scoring";

export interface ComplianceRadarChartProps {
  title: string;
  items: CategoryComplianceAverage[];
  comparisonItems?: CategoryComplianceAverage[];
  primaryLabel?: string;
  comparisonLabel?: string;
  scaleMode?: "adaptive" | "full";
  showPointLabels?: boolean;
  lineColor?: string;
  comparisonLineColor?: string;
  splitLineColor?: string;
  heightClassName?: string;
}

function wrapAxisLabel(name: string, maxChars = 18): string {
  const words = name.trim().split(/\s+/);
  if (words.length <= 1 || name.length <= maxChars) {
    return name;
  }
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.join("\n");
}

function computeRadarScale(scores: number[]): {
  min: number;
  splitNumber: number;
} {
  if (scores.length === 0) {
    return { min: 0, splitNumber: 5 };
  }
  const minScore = Math.min(...scores);
  const rawMin = Math.min(70, Math.max(0, Math.floor((minScore - 10) / 10) * 10));
  if (rawMin >= 60) {
    return { min: rawMin, splitNumber: (100 - rawMin) / 10 };
  }
  if (rawMin >= 20) {
    const steppedMin = Math.floor(rawMin / 20) * 20;
    return { min: steppedMin, splitNumber: (100 - steppedMin) / 20 };
  }
  return { min: 0, splitNumber: 5 };
}

export function ComplianceRadarChart({
  title,
  items,
  comparisonItems,
  primaryLabel = "Sebelum Audit (Self)",
  comparisonLabel = "Setelah Audit (Tervalidasi)",
  scaleMode = "adaptive",
  showPointLabels = true,
  lineColor = "#a21caf",
  comparisonLineColor = "#033c8b",
  splitLineColor = "#0ea5e9",
  heightClassName = "h-[340px]",
}: ComplianceRadarChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  const validScores = useMemo(
    () =>
      items
        .map((item) => item.averageScore)
        .filter((s): s is number => s !== null),
    [items]
  );

  const validComparisonScores = useMemo(
    () =>
      (comparisonItems ?? [])
        .map((item) => item.averageScore)
        .filter((s): s is number => s !== null),
    [comparisonItems]
  );

  const hasComparison = validComparisonScores.length > 0;

  useEffect(() => {
    const el = containerRef.current;
    if (
      !el ||
      items.length === 0 ||
      (validScores.length === 0 && validComparisonScores.length === 0)
    ) {
      if (chartRef.current) {
        chartRef.current.dispose();
        chartRef.current = null;
      }
      return;
    }

    const chart = chartRef.current ?? echarts.init(el);
    chartRef.current = chart;

    const scale =
      scaleMode === "full"
        ? { min: 0, splitNumber: 5 }
        : computeRadarScale([...validScores, ...validComparisonScores]);
    const indicators = items.map((item, index) => ({
      name: wrapAxisLabel(item.categoryName),
      min: scale.min,
      max: 100,
      // Tampilkan label skala nilai hanya pada sumbu pertama agar tidak bertumpuk di setiap kategori.
      axisLabel: { show: index === 0 },
    }));
    const values = items.map((item) =>
      item.averageScore !== null ? Number(item.averageScore.toFixed(2)) : scale.min
    );
    const comparisonMap = new Map(
      (comparisonItems ?? []).map((item) => [item.categoryCode, item])
    );
    const comparisonValues = items.map((item) => {
      const cmp = comparisonMap.get(item.categoryCode);
      return cmp && cmp.averageScore !== null
        ? Number(cmp.averageScore.toFixed(2))
        : scale.min;
    });

    const radarData = [
      {
        value: values,
        name: hasComparison ? primaryLabel : title,
        lineStyle: {
          color: lineColor,
          width: hasComparison ? 2.5 : 3,
          type: hasComparison ? ("dashed" as const) : ("solid" as const),
        },
        itemStyle: {
          color: lineColor,
        },
        areaStyle: {
          color:
            lineColor === "#dc2626"
              ? "rgba(220, 38, 38, 0.08)"
              : lineColor === "#033c8b"
                ? "rgba(3, 60, 139, 0.08)"
                : "rgba(162, 28, 175, 0.08)",
        },
        label: {
          show: showPointLabels && !hasComparison,
          backgroundColor: "#dc2626",
          color: "#ffffff",
          fontWeight: 700,
          fontSize: 11,
          padding: [3, 6],
          borderRadius: 2,
          formatter: (params: unknown) => {
            const p = params as {
              value?: unknown;
              dimensionIndex?: number;
            };
            if (
              typeof p.dimensionIndex === "number" &&
              items[p.dimensionIndex]
            ) {
              return formatScore(items[p.dimensionIndex]?.averageScore);
            }
            if (typeof p.value === "number") {
              return formatScore(p.value);
            }
            return "";
          },
        },
      },
      ...(hasComparison
        ? [
            {
              value: comparisonValues,
              name: comparisonLabel,
              lineStyle: {
                color: comparisonLineColor,
                width: 3,
              },
              itemStyle: {
                color: comparisonLineColor,
              },
              areaStyle: {
                color:
                  comparisonLineColor === "#dc2626"
                    ? "rgba(220, 38, 38, 0.1)"
                    : "rgba(3, 60, 139, 0.1)",
              },
              label: {
                show: showPointLabels,
                backgroundColor: comparisonLineColor,
                color: "#ffffff",
                fontWeight: 700,
                fontSize: 11,
                padding: [3, 6],
                borderRadius: 2,
                formatter: (params: unknown) => {
                  const p = params as {
                    dimensionIndex?: number;
                  };
                  if (
                    typeof p.dimensionIndex === "number" &&
                    items[p.dimensionIndex]
                  ) {
                    const cmp = comparisonMap.get(
                      items[p.dimensionIndex]!.categoryCode
                    );
                    return cmp && cmp.averageScore !== null
                      ? formatScore(cmp.averageScore)
                      : "";
                  }
                  return "";
                },
              },
            },
          ]
        : []),
    ];

    chart.setOption(
      {
        animationDuration: 450,
        tooltip: {
          trigger: "item",
          confine: true,
          formatter: () => {
            const rows = items.map((item) => {
              const selfText =
                item.averageScore !== null
                  ? `${formatScore(item.averageScore)}%`
                  : "n/a";
              if (!hasComparison) {
                const scoreText =
                  item.averageScore !== null
                    ? `<strong>${selfText}</strong> (${item.departmentCount} unit)`
                    : `<span style="color:#465468">n/a</span>`;
                return `<div style="display:flex;justify-content:space-between;gap:16px"><span>${item.categoryName}</span><span>${scoreText}</span></div>`;
              }
              const cmp = comparisonMap.get(item.categoryCode);
              const valScore = cmp?.averageScore ?? null;
              const valText = valScore !== null ? `${formatScore(valScore)}%` : "n/a";
              const delta = calculateScoreDelta(item.averageScore, valScore);
              const deltaText =
                delta !== null ? ` (${formatSignedDelta(delta)})` : "";
              return `<div style="display:flex;justify-content:space-between;gap:16px"><span>${item.categoryName}</span><span>Self: <strong>${selfText}</strong> | Validasi: <strong>${valText}</strong>${deltaText}</span></div>`;
            });
            return `<div style="min-width:240px"><div style="font-weight:700;margin-bottom:6px">${title}</div>${rows.join("")}</div>`;
          },
        },
        radar: {
          shape: "polygon",
          radius: "62%",
          center: ["50%", "54%"],
          startAngle: 90,
          splitNumber: scale.splitNumber,
          indicator: indicators,
          axisName: {
            color: "#465468",
            fontSize: 12,
            fontWeight: 600,
            lineHeight: 16,
          },
          axisLine: {
            show: false,
          },
          splitLine: {
            lineStyle: {
              color: splitLineColor,
              width: 1,
            },
          },
          splitArea: {
            show: false,
          },
          axisLabel: {
            show: false,
            color: "#465468",
            fontSize: 11,
            formatter: (val: number) => formatScore(val),
          },
        },
        series: [
          {
            name: title,
            type: "radar",
            symbol: "circle",
            symbolSize: 6,
            data: radarData,
          },
        ],
      },
      true
    );

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => chart.resize())
        : null;
    resizeObserver?.observe(el);
    const handleResize = () => chart.resize();
    window.addEventListener("resize", handleResize);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [
    comparisonItems,
    comparisonLabel,
    comparisonLineColor,
    hasComparison,
    items,
    lineColor,
    primaryLabel,
    scaleMode,
    showPointLabels,
    splitLineColor,
    title,
    validComparisonScores,
    validScores,
  ]);

  useEffect(() => {
    return () => {
      if (chartRef.current) {
        chartRef.current.dispose();
        chartRef.current = null;
      }
    };
  }, []);

  return (
    <div className="rounded-panel border border-line bg-surface p-4 space-y-2">
      <h3 className="text-center font-serif text-[17px] font-semibold text-ink">
        {title}
      </h3>
      {hasComparison ? (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[12px] text-ink-soft">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t-2 border-dashed"
              style={{ borderColor: lineColor }}
              aria-hidden="true"
            />
            <span>{primaryLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t-2"
              style={{ borderColor: comparisonLineColor }}
              aria-hidden="true"
            />
            <span className="font-semibold text-ink">{comparisonLabel}</span>
          </span>
        </div>
      ) : null}
      {items.length === 0 ||
      (validScores.length === 0 && validComparisonScores.length === 0) ? (
        <div className="flex h-[320px] items-center justify-center rounded-control border border-dashed border-line bg-paper px-4 text-center text-[13px] text-ink-soft">
          Belum ada skor jawaban yang dapat dirata-ratakan pada grafik radar.
        </div>
      ) : (
        <div
          ref={containerRef}
          className={`${heightClassName} w-full`}
          aria-label={title}
        />
      )}
    </div>
  );
}
