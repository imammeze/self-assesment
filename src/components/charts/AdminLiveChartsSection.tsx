"use client";

import { useCallback, useEffect, useState } from "react";
import { formatTimeWib } from "@/lib/format";
import type {
  AdminLiveChartsPayload,
  DepartmentFindingStatusCounts,
} from "@/modules/reports";
import type { CategoryComplianceAverage } from "@/modules/scoring";
import { ComplianceRadarChart } from "./ComplianceRadarChart";
import { FindingStatusLineChart } from "./FindingStatusLineChart";

export interface AdminLiveChartsSectionProps {
  periodId: string | null;
  periodName: string | null;
  periodYear: number | null;
  standardId: string | null;
  standardCode: string | null;
  initialCategoryRadar: CategoryComplianceAverage[];
  initialSelfCategoryRadar?: CategoryComplianceAverage[];
  initialValidatedCategoryRadar?: CategoryComplianceAverage[];
  initialFindingByDepartment: DepartmentFindingStatusCounts[];
}

const POLL_INTERVAL_MS = 30000;

export function AdminLiveChartsSection({
  periodId,
  periodName,
  periodYear,
  standardId,
  standardCode,
  initialCategoryRadar,
  initialSelfCategoryRadar,
  initialValidatedCategoryRadar,
  initialFindingByDepartment,
}: AdminLiveChartsSectionProps) {
  const [categoryRadar, setCategoryRadar] =
    useState<CategoryComplianceAverage[]>(initialCategoryRadar);
  const [selfCategoryRadar, setSelfCategoryRadar] = useState<
    CategoryComplianceAverage[]
  >(initialSelfCategoryRadar ?? initialCategoryRadar);
  const [validatedCategoryRadar, setValidatedCategoryRadar] = useState<
    CategoryComplianceAverage[]
  >(initialValidatedCategoryRadar ?? []);
  const [findingByDepartment, setFindingByDepartment] = useState<
    DepartmentFindingStatusCounts[]
  >(initialFindingByDepartment);
  const [lastUpdatedIso, setLastUpdatedIso] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchLatestCharts = useCallback(async () => {
    if (!periodId || !standardId) return;
    setIsRefreshing(true);
    try {
      const qs = new URLSearchParams({ periodId, standardId });
      const res = await fetch(`/api/dashboard/admin-charts?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as AdminLiveChartsPayload;
      setCategoryRadar(data.categoryRadar);
      setSelfCategoryRadar(data.selfCategoryRadar);
      setValidatedCategoryRadar(data.validatedCategoryRadar);
      setFindingByDepartment(data.findingByDepartment);
      setLastUpdatedIso(data.updatedAt);
    } catch {
      // Jaringan sementara gagal saat polling latar: abaikan dan coba pada siklus berikutnya
    } finally {
      setIsRefreshing(false);
    }
  }, [periodId, standardId]);

  useEffect(() => {
    if (!periodId || !standardId) return;

    const tick = () => {
      if (document.visibilityState === "visible") {
        void fetchLatestCharts();
      }
    };

    const timer = window.setInterval(tick, POLL_INTERVAL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchLatestCharts();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [periodId, standardId, fetchLatestCharts]);

  const stdLabel = standardCode ?? "ISO";
  const yearLabel = periodYear ? String(periodYear) : (periodName ?? "");
  const radarTitle = `${stdLabel} % Compliance ${yearLabel}`.trim();
  const findingTitle = `Finding Score Status - ${stdLabel} - ${yearLabel}`.trim();

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-[20px] font-semibold text-ink">
            Ringkasan Kepatuhan per Kategori & Status Temuan Unit
          </h2>
          <p className="text-[13px] text-ink-soft">
            Menghitung nilai kepatuhan lintas unit serta status temuan dari
            isian awal Auditee hingga tinjauan resmi Auditor secara otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[12px] text-ink-soft tabular-nums">
          <span className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-2.5 py-1">
            <span
              className="inline-block h-2 w-2 rounded-full bg-status-compliance-fg"
              aria-hidden="true"
            />
            <span>
              Otomatis (tiap 30 dtk)
              {lastUpdatedIso ? ` | Diperbarui ${formatTimeWib(lastUpdatedIso)}` : ""}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void fetchLatestCharts()}
            disabled={isRefreshing}
            className="inline-flex min-h-[32px] items-center rounded-button border border-line bg-surface px-3.5 py-1 text-[12px] font-semibold text-ink hover:bg-paper hover:border-line-strong disabled:opacity-60 cursor-pointer"
          >
            {isRefreshing ? "Memperbarui..." : "Perbarui grafik"}
          </button>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start">
        <ComplianceRadarChart
          title={radarTitle}
          items={selfCategoryRadar.length > 0 ? selfCategoryRadar : categoryRadar}
          comparisonItems={validatedCategoryRadar}
          lineColor="#6e7f96"
          comparisonLineColor="#033c8b"
        />
        <FindingStatusLineChart
          title={findingTitle}
          items={findingByDepartment}
        />
      </div>
    </section>
  );
}
