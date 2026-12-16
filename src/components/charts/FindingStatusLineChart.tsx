"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { FINDING_STATUS_LABELS, type FindingStatusKey } from "@/lib/labels";
import type { DepartmentFindingStatusCounts } from "@/modules/reports";

export interface FindingStatusLineChartProps {
  title: string;
  items: DepartmentFindingStatusCounts[];
}

const STATUS_SERIES: Array<{
  code: FindingStatusKey;
  label: string;
  color: string;
}> = [
  { code: "COMPLIANCE", label: FINDING_STATUS_LABELS.COMPLIANCE, color: "#00a651" },
  { code: "OFI", label: FINDING_STATUS_LABELS.OFI, color: "#0a2245" },
  { code: "MINOR_NC", label: FINDING_STATUS_LABELS.MINOR_NC, color: "#f59e0b" },
  { code: "MAJOR_NC", label: FINDING_STATUS_LABELS.MAJOR_NC, color: "#dc2626" },
  {
    code: "NOT_COMPLIANCE",
    label: FINDING_STATUS_LABELS.NOT_COMPLIANCE,
    color: "#6d28d9",
  },
];

function StatusLegendLineSwatch({ color }: { color: string }) {
  return (
    <svg
      width="20"
      height="10"
      viewBox="0 0 20 10"
      className="shrink-0"
      aria-hidden="true"
    >
      <line x1="1" y1="5" x2="19" y2="5" stroke={color} strokeWidth="2.2" />
      <circle cx="10" cy="5" r="3" fill={color} />
    </svg>
  );
}

export function FindingStatusLineChart({
  title,
  items,
}: FindingStatusLineChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || items.length === 0) {
      if (chartRef.current) {
        chartRef.current.dispose();
        chartRef.current = null;
      }
      return;
    }

    const chart = chartRef.current ?? echarts.init(el);
    chartRef.current = chart;

    const deptCodes = items.map((item) => item.departmentCode);

    chart.setOption(
      {
        animationDuration: 450,
        tooltip: {
          trigger: "axis",
          confine: true,
          formatter: (params: unknown) => {
            const list = Array.isArray(params) ? params : [];
            const first = list[0] as { dataIndex?: number } | undefined;
            const dept =
              typeof first?.dataIndex === "number"
                ? items[first.dataIndex]
                : undefined;
            if (!dept) return "";
            const rows = STATUS_SERIES.map(
              (s) =>
                `<div style="display:flex;justify-content:space-between;gap:14px"><span style="display:inline-flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:999px;background:${s.color};display:inline-block"></span>${s.label}</span><strong>${dept.counts[s.code]}</strong></div>`
            );
            return `<div style="min-width:190px"><div style="font-weight:700;margin-bottom:6px">${dept.departmentCode} - ${dept.departmentName}</div>${rows.join("")}</div>`;
          },
        },
        grid: {
          top: 16,
          right: 16,
          bottom: 8,
          left: 152,
          containLabel: false,
        },
        xAxis: {
          type: "category",
          boundaryGap: true,
          data: deptCodes,
          axisLabel: { show: false },
          axisTick: {
            show: true,
            alignWithLabel: true,
            lineStyle: { color: "#d5dde8" },
          },
          axisLine: {
            lineStyle: { color: "#94a3b8" },
          },
        },
        yAxis: {
          type: "value",
          min: 0,
          minInterval: 1,
          splitLine: {
            lineStyle: { color: "#e2e8f0" },
          },
          axisLabel: {
            color: "#465468",
            fontSize: 11,
          },
        },
        series: STATUS_SERIES.map((status) => ({
          name: status.label,
          type: "line",
          smooth: false,
          symbol: "circle",
          symbolSize: 7,
          lineStyle: {
            color: status.color,
            width: 2.5,
          },
          itemStyle: {
            color: status.color,
          },
          data: items.map((dept) => dept.counts[status.code]),
        })),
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
  }, [items]);

  useEffect(() => {
    return () => {
      if (chartRef.current) {
        chartRef.current.dispose();
        chartRef.current = null;
      }
    };
  }, []);

  const minInnerWidth = Math.max(540, 152 + items.length * 72 + 16);

  return (
    <div className="rounded-panel border border-line bg-surface p-4 space-y-2">
      <h3 className="text-center font-serif text-[17px] font-semibold text-ink">
        {title}
      </h3>
      {items.length === 0 ? (
        <div className="flex h-[320px] items-center justify-center rounded-control border border-dashed border-line bg-paper px-4 text-center text-[13px] text-ink-soft">
          Belum ada unit auditee pada periode dan standar ini.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div style={{ minWidth: `${minInnerWidth}px` }}>
            <div
              ref={containerRef}
              className="h-[245px] w-full"
              aria-label={title}
            />
            <div className="pr-[16px]">
              <table className="w-full table-fixed border-collapse border border-line text-[12px] tabular-nums">
                <colgroup>
                  <col className="w-[152px]" />
                  {items.map((dept) => (
                    <col key={dept.departmentId} />
                  ))}
                </colgroup>
                <thead>
                  <tr className="bg-paper text-ink">
                    <th className="border border-line px-2 py-1.5 text-left text-[11px] font-semibold text-ink-soft">
                      Status Temuan
                    </th>
                    {items.map((dept) => (
                      <th
                        key={dept.departmentId}
                        title={dept.departmentName}
                        className="border border-line px-1.5 py-1.5 text-center font-semibold"
                      >
                        {dept.departmentCode}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {STATUS_SERIES.map((status) => (
                    <tr key={status.code}>
                      <td className="border border-line px-2 py-1.5 font-semibold text-ink">
                        <span className="inline-flex items-center gap-2">
                          <StatusLegendLineSwatch color={status.color} />
                          <span>{status.label}</span>
                        </span>
                      </td>
                      {items.map((dept) => (
                        <td
                          key={dept.departmentId}
                          className="border border-line px-1.5 py-1.5 text-center text-ink"
                        >
                          {dept.counts[status.code]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
