"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { formatScore } from "@/lib/format";

export function PeriodComparisonBars({
  items,
}: {
  items: Array<{
    periodId: string;
    periodName: string;
    overallScore: number | null;
  }>;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || items.length === 0) return;

    const chart = echarts.init(el);
    chart.setOption({
      animation: false,
      grid: { top: 24, right: 16, bottom: 40, left: 48 },
      tooltip: {
        trigger: "axis",
        formatter: (params: unknown) => {
          const list = params as Array<{ name: string; value: number | null }>;
          const first = list[0];
          if (!first) return "";
          return `${first.name}: <strong>${formatScore(first.value)}</strong>`;
        },
      },
      xAxis: {
        type: "category",
        data: items.map((i) => i.periodName),
        axisLabel: { color: "#465468", fontSize: 12 },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 100,
        axisLabel: { color: "#465468", fontSize: 12 },
        splitLine: { lineStyle: { color: "#D5DDE8" } },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 44,
          itemStyle: { color: "#033C8B", borderRadius: [2, 2, 0, 0] },
          label: {
            show: true,
            position: "top",
            color: "#0F1D33",
            fontSize: 12,
            fontWeight: 600,
            formatter: (params: unknown) => {
              const p = params as { value?: number | null };
              return formatScore(p.value ?? null);
            },
          },
          data: items.map((i) =>
            i.overallScore === null ? null : Number(i.overallScore.toFixed(2))
          ),
        },
      ],
    });

    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [items]);

  if (items.length === 0) {
    return (
      <p className="text-[13px] text-ink-soft">
        Belum ada data perbandingan lintas periode.
      </p>
    );
  }

  return (
    <div
      ref={ref}
      className="h-[220px] w-full"
      aria-label="Grafik perbandingan skor kepatuhan antarperiode"
    />
  );
}
