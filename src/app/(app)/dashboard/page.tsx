import Link from "next/link";
import { requireAuth } from "@/lib/rbac";
import {
  ASSESSMENT_STATUS_LABELS,
  FINDING_FOLLOW_UP_LABELS,
  PERIOD_STATUS_LABELS,
  SCORE_SOURCE_LABELS,
} from "@/lib/labels";
import { formatDateWib, formatScore, formatSignedDelta } from "@/lib/format";
import {
  getAdminDashboardData,
  getAuditeeDashboardData,
} from "@/modules/reports";
import { AdminLiveChartsSection } from "@/components/charts/AdminLiveChartsSection";
import { AuditeeAssessmentSummaryPanel } from "@/components/charts/AuditeeAssessmentSummaryPanel";
import { ComplianceHeatmap } from "@/components/charts/ComplianceHeatmap";
import { FindingDistributionBars } from "@/components/charts/FindingDistributionBars";
import { PeriodComparisonBars } from "@/components/charts/PeriodComparisonBars";
import { StateNotice } from "@/components/ui/StateNotice";
import { FindingStatusMark, NeutralMark } from "@/components/ui/StatusMark";
import { DownloadIcon } from "@/components/ui/icons";

interface PageProps {
  searchParams: Promise<{
    periodId?: string;
    standardId?: string;
    sessionId?: string;
  }>;
}

export default async function DashboardPage({ searchParams }: PageProps) {
  const user = await requireAuth();
  const params = await searchParams;

  // DESIGN.md 6: Dashboard pemantauan untuk Admin dan Auditor (read-only bagi Auditor).
  if (user.activeRole === "ADMIN" || user.activeRole === "AUDITOR") {
    const isAuditorView = user.activeRole === "AUDITOR";
    const data = await getAdminDashboardData(user, {
      periodId: params.periodId || undefined,
      standardId: params.standardId || undefined,
    });
    const accessibleAssessmentIds = isAuditorView
      ? data.departments
          .filter(
            (dept) =>
              user.orgUnitIds.includes(dept.id) ||
              !user.blockedAuditUnitIds.includes(dept.id)
          )
          .map((dept) => dept.assessmentId)
      : undefined;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-serif text-[26px] font-semibold text-ink">
              Dashboard Kepatuhan ISO
            </h1>
            <p className="mt-1 text-[14px] text-ink-soft">
              Matriks kepatuhan departemen per kategori, perbandingan periode,
              distribusi temuan, dan temuan lewat tenggat.
            </p>
          </div>

          {data.selectedPeriodId && data.selectedStandardId ? (
            <a
              href={`/api/reports/matrix?periodId=${encodeURIComponent(data.selectedPeriodId)}&standardId=${encodeURIComponent(data.selectedStandardId)}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-button border border-line bg-surface px-4 py-1.5 text-[14px] font-semibold text-ink hover:bg-paper hover:border-line-strong"
            >
              <DownloadIcon size={15} />
              Ekspor Matriks Excel
            </a>
          ) : null}
        </div>

        <form
          method="get"
          className="flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4"
        >
          <div className="min-w-[200px] space-y-1">
            <label
              htmlFor="dash-period"
              className="block text-[13px] font-semibold text-ink"
            >
              Periode
            </label>
            <select
              id="dash-period"
              name="periodId"
              defaultValue={data.selectedPeriodId ?? ""}
              className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
            >
              {data.periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.year})
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[200px] space-y-1">
            <label
              htmlFor="dash-std"
              className="block text-[13px] font-semibold text-ink"
            >
              Standar ISO
            </label>
            <select
              id="dash-std"
              name="standardId"
              defaultValue={data.selectedStandardId ?? ""}
              className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
            >
              {data.standards.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center rounded-button bg-navy-deep px-5 text-[14px] font-semibold text-white hover:bg-accent cursor-pointer"
          >
            Tampilkan
          </button>

          {data.selectedPeriodName ? (
            <div className="ml-auto text-right text-[13px] tabular-nums">
              <p className="text-ink-soft">
                Sumber skor:{" "}
                <strong className="text-ink">
                  {data.scoreSource === "NONE"
                    ? "Belum ada jawaban"
                    : SCORE_SOURCE_LABELS[data.scoreSource]}
                </strong>
              </p>
              <p className="text-ink-soft">
                Rata-rata lintas departemen:{" "}
                <strong className="text-[16px] text-accent">
                  {formatScore(data.overallCrossDepartmentScore)}
                </strong>
              </p>
            </div>
          ) : null}
        </form>

        {data.departments.length === 0 ? (
          <StateNotice
            title="Belum ada assessment pada periode atau standar ini"
            description={
              isAuditorView
                ? "Periode self assessment pada standar ini belum dibuka atau belum memiliki unit auditee."
                : "Buka periode baru di menu Periode & Penugasan setelah struktur organisasi dan bank pertanyaan siap."
            }
            action={
              isAuditorView ? (
                <Link
                  href="/review"
                  className="text-[14px] font-semibold text-accent underline"
                >
                  Buka Pelaksanaan Audit
                </Link>
              ) : (
                <Link
                  href="/admin/periods"
                  className="text-[14px] font-semibold text-accent underline"
                >
                  Kelola Periode & Penugasan
                </Link>
              )
            }
          />
        ) : (
          <>
            <section className="space-y-3">
              <h2 className="font-serif text-[20px] font-semibold text-ink">
                Matriks Departemen x Kategori ({data.selectedStandardCode})
              </h2>
              <ComplianceHeatmap
                departments={data.departments}
                categories={data.categories}
                cells={data.cells}
                lowestCells={data.lowestCells}
                accessibleAssessmentIds={accessibleAssessmentIds}
              />
            </section>

            <section className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-panel border border-line bg-surface p-4 space-y-3">
                <h2 className="font-serif text-[18px] font-semibold text-ink">
                  Perbandingan Antarperiode ({data.selectedStandardCode})
                </h2>
                <PeriodComparisonBars items={data.periodTrend} />
              </div>

              <div className="rounded-panel border border-line bg-surface p-4 space-y-3">
                <h2 className="font-serif text-[18px] font-semibold text-ink">
                  Distribusi Status & Poin Temuan (Terpisah dari Skor Jawaban)
                </h2>
                <FindingDistributionBars
                  summary={data.findingSummary}
                  selfSummary={data.selfFindingSummary}
                  validatedSummary={data.validatedFindingSummary}
                />
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-serif text-[20px] font-semibold text-ink">
                    Perbandingan Skor Sebelum dan Setelah Audit (
                    {data.selectedStandardCode})
                  </h2>
                  <p className="text-[13px] text-ink-soft">
                    Skor Setelah Audit dihitung hanya dari butir yang sudah
                    divalidasi auditor, dengan penanda progres butir
                    tervalidasi per departemen.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-panel border border-line bg-surface">
                <table className="w-full border-collapse text-left text-[14px] tabular-nums">
                  <thead>
                    <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                      <th scope="col" className="px-3 py-2.5">
                        Departemen
                      </th>
                      <th scope="col" className="px-3 py-2.5 w-36">
                        Validasi Auditor
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right w-40">
                        Sebelum Audit (Self)
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right w-44">
                        Setelah Audit (Validasi)
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right w-28">
                        Selisih
                      </th>
                      <th scope="col" className="px-3 py-2.5 w-36">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.departments.map((dept) => {
                      const canOpen =
                        !accessibleAssessmentIds ||
                        accessibleAssessmentIds.includes(dept.assessmentId);
                      const deltaClass =
                        dept.overallDelta === null ||
                        Math.abs(dept.overallDelta) < 0.005
                          ? "text-ink-soft"
                          : dept.overallDelta > 0
                            ? "text-success-text"
                            : "text-danger";

                      return (
                        <tr key={dept.id} className="hover:bg-paper/60">
                          <th
                            scope="row"
                            className="px-3 py-2.5 font-semibold text-ink"
                          >
                            {canOpen ? (
                              <Link
                                href={`/assessments/${dept.assessmentId}`}
                                className="hover:text-accent hover:underline"
                              >
                                {dept.code} - {dept.name}
                              </Link>
                            ) : (
                              <span>
                                {dept.code} - {dept.name}
                              </span>
                            )}
                          </th>
                          <td className="px-3 py-2.5 text-ink">
                            {dept.validatedCount}/{dept.applicableCount} butir
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-ink">
                            {formatScore(dept.selfOverallScore)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-ink">
                            {formatScore(dept.validatedOverallScore)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-semibold ${deltaClass}`}
                          >
                            {formatSignedDelta(dept.overallDelta)}
                          </td>
                          <td className="px-3 py-2.5">
                            <NeutralMark emphasized={dept.status === "COMPLETED"}>
                              {ASSESSMENT_STATUS_LABELS[dept.status]}
                            </NeutralMark>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-line-strong bg-paper font-semibold text-ink">
                      <th scope="row" className="px-3 py-2.5">
                        Rata-rata Lintas Departemen
                      </th>
                      <td className="px-3 py-2.5">
                        {data.totalValidatedCount}/{data.totalApplicableCount}{" "}
                        butir
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatScore(data.overallCrossDepartmentSelfScore)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-accent">
                        {formatScore(data.overallCrossDepartmentValidatedScore)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right ${
                          data.overallCrossDepartmentDelta === null ||
                          Math.abs(data.overallCrossDepartmentDelta) < 0.005
                            ? "text-ink-soft"
                            : data.overallCrossDepartmentDelta > 0
                              ? "text-success-text"
                              : "text-danger"
                        }`}
                      >
                        {formatSignedDelta(data.overallCrossDepartmentDelta)}
                      </td>
                      <td className="px-3 py-2.5 text-[12px] font-normal text-ink-soft">
                        -
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            <AdminLiveChartsSection
              key={`${data.selectedPeriodId ?? ""}-${data.selectedStandardId ?? ""}`}
              periodId={data.selectedPeriodId}
              periodName={data.selectedPeriodName}
              periodYear={data.selectedPeriodYear}
              standardId={data.selectedStandardId}
              standardCode={data.selectedStandardCode}
              initialCategoryRadar={data.categoryRadar}
              initialSelfCategoryRadar={data.selfCategoryRadar}
              initialValidatedCategoryRadar={data.validatedCategoryRadar}
              initialFindingByDepartment={data.findingByDepartment}
            />
          </>
        )}

        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-[20px] font-semibold text-ink">
              Temuan Lewat Tenggat
            </h2>
            <Link
              href="/findings?overdueOnly=1"
              className="text-[13px] font-semibold text-accent underline"
            >
              Lihat semua temuan lewat tenggat
            </Link>
          </div>

          {data.overdueFindings.length === 0 ? (
            <StateNotice
              title="Tidak ada temuan yang melewati tenggat"
              description="Seluruh temuan terbuka masih berada dalam batas tenggat perbaikan atau belum ada temuan yang dicatat."
            />
          ) : (
            <div className="overflow-x-auto rounded-panel border border-line bg-surface">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                    <th className="px-3 py-2">Departemen</th>
                    <th className="px-3 py-2">Standar & Klausul</th>
                    <th className="px-3 py-2">Status Temuan</th>
                    <th className="px-3 py-2">Tenggat</th>
                    <th className="px-3 py-2">PIC</th>
                    <th className="px-3 py-2">Tindak Lanjut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.overdueFindings.map((f) => {
                    const canOpenFindingAssessment =
                      !isAuditorView ||
                      user.orgUnitIds.includes(f.orgUnitId) ||
                      !user.blockedAuditUnitIds.includes(f.orgUnitId);
                    return (
                      <tr key={f.id}>
                        <td className="px-3 py-2 font-semibold tabular-nums">
                          {f.departmentCode}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {canOpenFindingAssessment ? (
                            <Link
                              href={`/assessments/${f.assessmentId}`}
                              className="text-accent hover:underline"
                            >
                              {f.standardCode} - Klausul {f.clauseCode}
                            </Link>
                          ) : (
                            <span className="text-ink">
                              {f.standardCode} - Klausul {f.clauseCode}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <FindingStatusMark
                            code={f.statusCode}
                            label={f.statusLabel}
                            point={f.point}
                          />
                        </td>
                        <td className="px-3 py-2 font-semibold text-danger tabular-nums">
                          {formatDateWib(f.dueDate)}
                        </td>
                        <td className="px-3 py-2 text-ink-soft">
                          {f.picName ?? "-"}
                        </td>
                        <td className="px-3 py-2">
                          <NeutralMark>
                            {FINDING_FOLLOW_UP_LABELS[f.followUpStatus]}
                          </NeutralMark>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  // AUDITEE DASHBOARD: ringkasan grafik & data hasil, daftar sesi self assessment, dan temuan terbuka.
  const auditeeData = await getAuditeeDashboardData(user);
  const sessionsWithResults = auditeeData.assessments.filter(
    (asm) => asm.resultSummary !== null
  );
  const selectedSummarySession =
    sessionsWithResults.find((asm) => asm.id === params.sessionId) ??
    sessionsWithResults[0] ??
    null;

  return (
    <div className="w-full space-y-8">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Dashboard Self Assessment
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Pantau hasil kepatuhan dan distribusi temuan unit Anda, serta kelola
          sesi self assessment yang dibuka maupun riwayat sesi sebelumnya.
        </p>
      </div>

      {auditeeData.assessments.length === 0 ? (
        <StateNotice
          title="Belum ada sesi self assessment untuk unit Anda"
          description="Saat Admin membuka periode self assessment baru, daftar sesi dan hasil unit Anda akan tampil di sini."
        />
      ) : (
        <>
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-serif text-[20px] font-semibold text-ink">
                  Hasil & Grafik Kepatuhan
                </h2>
                <p className="text-[13px] text-ink-soft">
                  Menampilkan Finding Score, persentase kepatuhan per kategori,
                  serta grafik Radar untuk sesi yang sudah dikirim atau selesai.
                </p>
              </div>

              {sessionsWithResults.length > 1 && selectedSummarySession ? (
                <form
                  method="get"
                  className="flex flex-wrap items-end gap-2"
                >
                  <label className="space-y-1">
                    <span className="block text-[12px] font-semibold text-ink-soft">
                      Pilih sesi hasil
                    </span>
                    <select
                      name="sessionId"
                      defaultValue={selectedSummarySession.id}
                      className="block min-w-[240px] min-h-[40px] rounded-input border border-line bg-surface px-3.5 py-2 text-[13px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                    >
                      {sessionsWithResults.map((asm) => (
                        <option key={asm.id} value={asm.id}>
                          {asm.periodName} - {asm.standardCode} ({asm.departmentCode})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] items-center rounded-button bg-navy-deep px-5 text-[13px] font-semibold text-white hover:bg-accent cursor-pointer"
                  >
                    Tampilkan
                  </button>
                </form>
              ) : null}
            </div>

            {selectedSummarySession && selectedSummarySession.resultSummary ? (
              <AuditeeAssessmentSummaryPanel
                standardCode={selectedSummarySession.standardCode}
                standardVersion={selectedSummarySession.standardVersion}
                unitLabel={`${selectedSummarySession.departmentCode} - ${selectedSummarySession.departmentName}`}
                periodLabel={selectedSummarySession.periodName}
                summary={selectedSummarySession.resultSummary}
              />
            ) : (
              <StateNotice
                title="Belum ada hasil self assessment yang dapat ditampilkan"
                description="Grafik Radar, Finding Score, dan persentase kepatuhan akan tampil setelah Anda menyelesaikan pengisian dan mengirim sesi ke auditor."
              />
            )}
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="font-serif text-[20px] font-semibold text-ink">
                Daftar Sesi Self Assessment ({auditeeData.assessments.length})
              </h2>
              <p className="text-[13px] text-ink-soft">
                Pilih sesi untuk melihat detail kelengkapan per kategori, grafik
                hasil, atau membuka lembar kerja pengisian.
              </p>
            </div>

            <div className="overflow-x-auto rounded-panel border border-line bg-surface">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                    <th className="px-3 py-2.5">Periode</th>
                    <th className="px-3 py-2.5">Standar</th>
                    <th className="px-3 py-2.5">Unit</th>
                    <th className="px-3 py-2.5">Progres Pengisian</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 w-28">Skor</th>
                    <th className="px-3 py-2.5 w-1 whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {auditeeData.assessments.map((asm) => {
                    const totalQuestions = asm.categories.reduce(
                      (sum, cat) => sum + cat.total,
                      0
                    );
                    const totalAnswered = asm.categories.reduce(
                      (sum, cat) => sum + cat.answered,
                      0
                    );
                    const totalWithEvidence = asm.categories.reduce(
                      (sum, cat) => sum + cat.withEvidence,
                      0
                    );
                    return (
                      <tr key={asm.id}>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-ink">
                            {asm.periodName}
                          </p>
                          <p className="mt-0.5 text-[12px] text-ink-soft">
                            Periode {PERIOD_STATUS_LABELS[asm.periodStatus]}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums font-semibold text-ink">
                          {asm.standardCode} ({asm.standardVersion})
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-semibold text-ink tabular-nums">
                            {asm.departmentCode}
                          </span>{" "}
                          <span className="text-ink-soft">
                            - {asm.departmentName}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums">
                          <p className="text-ink">
                            {totalAnswered} / {totalQuestions} terjawab
                          </p>
                          <p
                            className={`text-[12px] ${
                              totalQuestions > 0 &&
                              totalWithEvidence === totalQuestions
                                ? "font-semibold text-success-text"
                                : "text-ink-soft"
                            }`}
                          >
                            {totalWithEvidence} / {totalQuestions} lengkap
                          </p>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {asm.periodStatus === "CLOSED" ? (
                              <NeutralMark>Periode Ditutup</NeutralMark>
                            ) : null}
                            <NeutralMark
                              emphasized={asm.status === "NEEDS_REVISION"}
                            >
                              {ASSESSMENT_STATUS_LABELS[asm.status]}
                            </NeutralMark>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-semibold tabular-nums text-ink">
                          {asm.resultSummary
                            ? formatScore(asm.resultSummary.overallScore)
                            : "-"}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <Link
                            href={`/sessions/${asm.id}`}
                            className="inline-flex min-h-[34px] items-center rounded-button bg-navy-deep px-4 py-1 text-[13px] font-semibold text-white hover:bg-accent"
                          >
                            Detail sesi
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {auditeeData.openFindings.length > 0 ? (
        <section className="space-y-3 border-t border-line pt-6">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-[20px] font-semibold text-ink">
              Temuan Terbuka Departemen Anda
            </h2>
            <Link
              href="/findings"
              className="text-[13px] font-semibold text-accent underline"
            >
              Kelola tindak lanjut
            </Link>
          </div>
          <div className="overflow-x-auto rounded-panel border border-line bg-surface">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                  <th className="px-3 py-2">Standar & Klausul</th>
                  <th className="px-3 py-2">Status Temuan</th>
                  <th className="px-3 py-2">Tenggat</th>
                  <th className="px-3 py-2">Tindak Lanjut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {auditeeData.openFindings.map((f) => (
                  <tr key={f.id}>
                    <td className="px-3 py-2 font-semibold tabular-nums">
                      {f.standardCode} - Klausul {f.clauseCode}
                    </td>
                    <td className="px-3 py-2">
                      <FindingStatusMark
                        code={f.statusCode}
                        label={f.statusLabel}
                        point={f.point}
                      />
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {formatDateWib(f.dueDate)}
                    </td>
                    <td className="px-3 py-2">
                      <NeutralMark>
                        {FINDING_FOLLOW_UP_LABELS[f.followUpStatus]}
                      </NeutralMark>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
