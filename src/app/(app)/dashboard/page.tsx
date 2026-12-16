import Link from "next/link";
import { requireAuth } from "@/lib/rbac";
import {
  ASSESSMENT_STATUS_LABELS,
  FINDING_FOLLOW_UP_LABELS,
  ORG_UNIT_TYPE_LABELS,
  SCORE_SOURCE_LABELS,
} from "@/lib/labels";
import { formatDateWib, formatScore } from "@/lib/format";
import { listAuditorReviewQueue } from "@/modules/assessments";
import { listFindingsForUser } from "@/modules/findings";
import {
  getAdminDashboardData,
  getAuditeeDashboardData,
} from "@/modules/reports";
import { AdminLiveChartsSection } from "@/components/charts/AdminLiveChartsSection";
import { AuditeeAssessmentSummaryPanel } from "@/components/charts/AuditeeAssessmentSummaryPanel";
import { ComplianceHeatmap } from "@/components/charts/ComplianceHeatmap";
import { FindingDistributionBars } from "@/components/charts/FindingDistributionBars";
import { PeriodComparisonBars } from "@/components/charts/PeriodComparisonBars";
import { DocumentHeaderBlock } from "@/components/ui/DocumentHeaderBlock";
import { StateNotice } from "@/components/ui/StateNotice";
import { FindingStatusMark, NeutralMark } from "@/components/ui/StatusMark";
import { DownloadIcon } from "@/components/ui/icons";

interface PageProps {
  searchParams: Promise<{
    periodId?: string;
    standardId?: string;
  }>;
}

function getAuditeeActionLabel(input: {
  status: string;
  totalQuestions: number;
  totalAnswered: number;
  totalWithEvidence: number;
}): string {
  const isEditable =
    input.status === "DRAFT" || input.status === "NEEDS_REVISION";
  if (!isEditable) {
    return "Buka lembar kerja assessment";
  }
  if (input.status === "NEEDS_REVISION") {
    return "Lanjutkan pengisian";
  }
  if (
    input.totalQuestions > 0 &&
    input.totalWithEvidence === input.totalQuestions
  ) {
    return "Buka lembar kerja assessment";
  }
  if (input.totalAnswered === 0) {
    return "Mulai pengisian";
  }
  return "Lanjutkan pengisian";
}

export default async function DashboardPage({ searchParams }: PageProps) {
  const user = await requireAuth();
  const params = await searchParams;

  // DESIGN.md 6: Susunan layar dashboard berbeda sesuai pekerjaan tiap peran.
  if (user.activeRole === "ADMIN") {
    const data = await getAdminDashboardData(user, {
      periodId: params.periodId || undefined,
      standardId: params.standardId || undefined,
    });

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
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3.5 py-1.5 text-[14px] font-semibold text-ink hover:bg-paper"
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
              className="block w-full min-h-[38px] rounded-control border border-line-strong bg-surface px-2.5 text-[14px]"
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
              className="block w-full min-h-[38px] rounded-control border border-line-strong bg-surface px-2.5 text-[14px]"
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
            className="inline-flex min-h-[38px] items-center rounded-control bg-accent px-4 text-[14px] font-semibold text-white hover:bg-accent-strong"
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
            description="Buka periode baru di menu Periode & Penugasan setelah struktur organisasi dan bank pertanyaan siap."
            action={
              <Link
                href="/admin/periods"
                className="text-[14px] font-semibold text-accent underline"
              >
                Kelola Periode & Penugasan
              </Link>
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
                <FindingDistributionBars summary={data.findingSummary} />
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
                  {data.overdueFindings.map((f) => (
                    <tr key={f.id}>
                      <td className="px-3 py-2 font-semibold tabular-nums">
                        {f.departmentCode}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        <Link
                          href={`/assessments/${f.assessmentId}`}
                          className="text-accent hover:underline"
                        >
                          {f.standardCode} - Klausul {f.clauseCode}
                        </Link>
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
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (user.activeRole === "AUDITOR") {
    const [queue, waitingFindings] = await Promise.all([
      listAuditorReviewQueue(user),
      listFindingsForUser(user, {
        followUpStatus: "WAITING_VERIFICATION",
        pageSize: 15,
      }),
    ]);

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-serif text-[26px] font-semibold text-ink">
            Antrean Kerja Auditor
          </h1>
          <p className="mt-1 text-[14px] text-ink-soft">
            Assessment penugasan diurutkan menurut jadwal audit, diikuti temuan
            yang menunggu verifikasi penutupan.
          </p>
        </div>

        <section className="space-y-3">
          <h2 className="font-serif text-[20px] font-semibold text-ink">
            Assessment Penugasan ({queue.length})
          </h2>
          {queue.length === 0 ? (
            <StateNotice
              title="Belum ada assessment yang ditugaskan"
              description="Hubungi Admin bila Anda seharusnya menerima penugasan audit pada periode aktif."
            />
          ) : (
            <div className="overflow-x-auto rounded-panel border border-line bg-surface">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                    <th className="px-3 py-2.5">Departemen</th>
                    <th className="px-3 py-2.5">Standar</th>
                    <th className="px-3 py-2.5">Jadwal</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Menunggu Tinjauan</th>
                    <th className="px-3 py-2.5">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {queue.map((item) => (
                    <tr key={item.id} className="hover:bg-paper/60">
                      <td className="px-3 py-2.5">
                        <span className="font-semibold tabular-nums">
                          {item.departmentCode}
                        </span>{" "}
                        {item.departmentName}
                      </td>
                      <td className="px-3 py-2.5 font-semibold">
                        {item.standardCode}
                        <span className="block text-[12px] font-normal text-ink-soft">
                          {item.periodName}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-ink-soft">
                        {item.auditDate
                          ? formatDateWib(item.auditDate)
                          : "Belum dijadwalkan"}
                      </td>
                      <td className="px-3 py-2.5">
                        <NeutralMark
                          emphasized={
                            item.status === "SUBMITTED" ||
                            item.status === "IN_REVIEW"
                          }
                        >
                          {ASSESSMENT_STATUS_LABELS[item.status]}
                        </NeutralMark>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">
                        <strong>{item.pendingReviewCount}</strong> /{" "}
                        {item.totalQuestions}
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/assessments/${item.id}`}
                          className="inline-flex min-h-[34px] items-center rounded-control bg-accent px-3 py-1 text-[13px] font-semibold text-white hover:bg-accent-strong"
                        >
                          Buka lembar
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-[20px] font-semibold text-ink">
              Temuan Menunggu Verifikasi ({waitingFindings.items.length})
            </h2>
            <Link
              href="/findings?followUpStatus=WAITING_VERIFICATION"
              className="text-[13px] font-semibold text-accent underline"
            >
              Buka daftar temuan
            </Link>
          </div>
          {waitingFindings.items.length === 0 ? (
            <StateNotice
              title="Tidak ada temuan menunggu verifikasi"
              description="Temuan yang telah dilengkapi bukti perbaikan oleh Auditee akan muncul di sini untuk Anda verifikasi."
            />
          ) : (
            <div className="overflow-x-auto rounded-panel border border-line bg-surface">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                    <th className="px-3 py-2">Departemen & Klausul</th>
                    <th className="px-3 py-2">Status Temuan</th>
                    <th className="px-3 py-2">PIC & Mitigasi</th>
                    <th className="px-3 py-2">Tenggat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {waitingFindings.items.map((f) => (
                    <tr key={f.id}>
                      <td className="px-3 py-2 font-semibold tabular-nums">
                        {f.departmentCode} - {f.standardCode} ({f.clauseCode})
                      </td>
                      <td className="px-3 py-2">
                        <FindingStatusMark
                          code={f.statusCode}
                          label={f.statusLabel}
                          point={f.point}
                        />
                      </td>
                      <td className="px-3 py-2 text-ink-soft">
                        {f.picName ?? "-"}: {f.mitigationPlan ?? "-"}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {formatDateWib(f.dueDate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  // AUDITEE DASHBOARD (DESIGN.md 6: blok kepala dokumen, baris kategori, 1 CTA lanjutkan, temuan terbuka)
  const auditeeData = await getAuditeeDashboardData(user);

  return (
    <div className="w-full space-y-8">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Lembar Kerja Self Assessment
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Pantau kelengkapan jawaban dan evidence per kategori, lalu kirim ke
          auditor setelah seluruh butir lengkap.
        </p>
      </div>

      {auditeeData.assessments.length === 0 ? (
        <StateNotice
          title="Belum ada assessment aktif untuk departemen Anda"
          description="Saat Admin membuka periode self assessment baru, daftar pertanyaan departemen Anda akan tampil di sini."
        />
      ) : (
        <div className="space-y-8">
          {auditeeData.assessments.map((asm) => {
            const continueHref = asm.firstIncompleteQuestionId
              ? `/assessments/${asm.id}#q-${asm.firstIncompleteQuestionId}`
              : `/assessments/${asm.id}`;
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
            const actionLabel = getAuditeeActionLabel({
              status: asm.status,
              totalQuestions,
              totalAnswered,
              totalWithEvidence,
            });

            return (
              <section key={asm.id} className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-serif text-[20px] font-semibold text-ink">
                    {asm.standardCode} ({asm.standardVersion}) - {asm.departmentCode}
                  </h2>
                  <NeutralMark emphasized={asm.status === "NEEDS_REVISION"}>
                    {ASSESSMENT_STATUS_LABELS[asm.status]}
                  </NeutralMark>
                </div>

                <DocumentHeaderBlock
                  items={[
                    { label: "Periode", value: asm.periodName },
                    { label: "Direktorat / Divisi", value: `${asm.directorateName} / ${asm.divisionName}` },
                    {
                      label: ORG_UNIT_TYPE_LABELS[asm.orgUnitType],
                      value: `${asm.departmentCode} - ${asm.departmentName}`,
                    },
                    { label: "Auditor", value: asm.auditorNames },
                    {
                      label: "Jadwal Audit",
                      value: asm.auditDate
                        ? formatDateWib(asm.auditDate)
                        : "Belum dijadwalkan",
                    },
                    {
                      label: "Lokasi",
                      value:
                        [asm.location, asm.room].filter(Boolean).join(" / ") || "-",
                    },
                  ]}
                />

                <div className="overflow-x-auto rounded-panel border border-line bg-surface">
                  <table className="w-full border-collapse text-left text-[14px]">
                    <thead>
                      <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                        <th className="px-3 py-2">Kategori</th>
                        <th className="px-3 py-2 w-36">Terjawab</th>
                        <th className="px-3 py-2 w-40">Dengan Evidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {asm.categories.map((cat) => (
                        <tr key={cat.categoryCode}>
                          <td className="px-3 py-2.5 font-semibold text-ink">
                            {cat.categoryName}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums">
                            {cat.answered} / {cat.total}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums">
                            <span
                              className={
                                cat.withEvidence === cat.total
                                  ? "font-semibold text-success-text"
                                  : "text-ink"
                              }
                            >
                              {cat.withEvidence} / {cat.total}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {asm.resultSummary ? (
                  <AuditeeAssessmentSummaryPanel
                    standardCode={asm.standardCode}
                    standardVersion={asm.standardVersion}
                    unitLabel={`${asm.departmentCode} - ${asm.departmentName}`}
                    summary={asm.resultSummary}
                  />
                ) : null}

                <div>
                  <Link
                    href={continueHref}
                    className="inline-flex min-h-[40px] items-center rounded-control bg-accent px-4 py-2 text-[14px] font-semibold text-white hover:bg-accent-strong"
                  >
                    {actionLabel}
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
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
