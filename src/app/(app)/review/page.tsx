import Link from "next/link";
import { requireAuditorOrAdmin } from "@/lib/rbac";
import {
  ASSESSMENT_STATUS_LABELS,
  ORG_UNIT_TYPE_LABELS,
  PERIOD_STATUS_LABELS,
} from "@/lib/labels";
import { formatDateWib } from "@/lib/format";
import { listPeriodsForAuditorMonitoring } from "@/modules/periods";
import { NeutralMark } from "@/components/ui/StatusMark";
import { StateNotice } from "@/components/ui/StateNotice";

export default async function AuditorExecutionPage() {
  const user = await requireAuditorOrAdmin();
  const periods = await listPeriodsForAuditorMonitoring(user);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Pelaksanaan Audit
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Pemantauan seluruh periode dan sesi audit. Anda dapat membuka lembar
          kerja untuk melakukan validasi pada sesi penugasan Anda, atau melihat
          hasil audit unit lain dalam mode baca-saja.
        </p>
      </div>

      {periods.length === 0 ? (
        <StateNotice
          title="Belum ada periode penilaian"
          description="Admin belum membuat periode self assessment. Daftar periode dan penugasan akan muncul di sini setelah dibuat."
          action={
            <Link
              href="/dashboard"
              className="text-[14px] font-semibold text-accent underline"
            >
              Kembali ke Dashboard
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {periods.map((period) => (
            <section
              key={period.id}
              className="rounded-panel border border-line bg-surface"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper px-4 py-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-[19px] font-semibold text-ink">
                      {period.name}
                    </h2>
                    <NeutralMark emphasized={period.status === "OPEN"}>
                      {PERIOD_STATUS_LABELS[period.status]}
                    </NeutralMark>
                    {period.autoCloseOnEndDate ? (
                      <NeutralMark>Tutup otomatis</NeutralMark>
                    ) : null}
                  </div>
                  <p className="text-[13px] text-ink-soft tabular-nums">
                    Tahun {period.year} | {formatDateWib(period.startDate)} s.d.{" "}
                    {formatDateWib(period.endDate)} | Standar:{" "}
                    {period.standards.map((s) => s.standard.code).join(", ")} |{" "}
                    {period.autoCloseOnEndDate
                      ? "Tutup otomatis setelah tanggal selesai"
                      : "Tutup manual oleh Admin"}
                  </p>
                </div>
              </div>

              {period.assessments.length === 0 ? (
                <p className="px-4 py-4 text-[14px] text-ink-soft">
                  Periode masih berstatus Draf dan belum memiliki sesi
                  assessment.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[14px]">
                    <thead>
                      <tr className="border-b border-line text-[12px] text-ink-soft">
                        <th className="px-3 py-2">Unit Auditee</th>
                        <th className="px-3 py-2">Standar</th>
                        <th className="px-3 py-2">Butir</th>
                        <th className="px-3 py-2">Auditor Penugasan</th>
                        <th className="px-3 py-2">Jadwal & Lokasi</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {period.assessments.map((asm) => (
                        <tr key={asm.id} className="hover:bg-paper/50">
                          <td className="px-3 py-2.5">
                            <span className="font-semibold text-ink tabular-nums">
                              {asm.orgUnit.code}
                            </span>{" "}
                            <span className="text-ink">{asm.orgUnit.name}</span>
                            <span className="block text-[12px] text-ink-soft">
                              {ORG_UNIT_TYPE_LABELS[asm.orgUnit.type]}
                              {asm.orgUnit.parent
                                ? ` | ${[asm.orgUnit.parent.parent?.code, asm.orgUnit.parent.code].filter(Boolean).join(" / ")}`
                                : ""}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                            {asm.standard.code}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums">
                            {asm._count.questions}
                          </td>
                          <td className="px-3 py-2.5 text-[13px]">
                            {asm.auditors.length > 0 ? (
                              asm.auditors.map((a) => (
                                <div key={a.user.id}>
                                  <span className="font-semibold text-ink">
                                    {a.slot === "PRIMARY"
                                      ? "Auditor 1:"
                                      : "Auditor 2:"}
                                  </span>{" "}
                                  {a.user.name}
                                  {a.user.id === user.id ? (
                                    <span className="ml-1.5 inline-block rounded-control bg-heat-0 px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                                      Penugasan Anda
                                    </span>
                                  ) : null}
                                </div>
                              ))
                            ) : (
                              <span className="text-danger">Belum ditugaskan</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-[13px] text-ink-soft tabular-nums">
                            <div>
                              {asm.auditDate
                                ? formatDateWib(asm.auditDate)
                                : "Belum dijadwalkan"}
                              {asm.auditTimeSlot ? ` (${asm.auditTimeSlot})` : ""}
                            </div>
                            {asm.location || asm.room ? (
                              <div>
                                {[asm.location, asm.room].filter(Boolean).join(" / ")}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5">
                            <NeutralMark emphasized={asm.status === "COMPLETED"}>
                              {ASSESSMENT_STATUS_LABELS[asm.status]}
                            </NeutralMark>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {asm.canOpenForValidation ? (
                              <Link
                                href={`/assessments/${asm.id}`}
                                className="inline-flex min-h-[34px] items-center rounded-button bg-navy-deep px-4 py-1 text-[13px] font-semibold text-white hover:bg-accent"
                              >
                                Buka lembar
                              </Link>
                            ) : asm.canViewReadOnly ? (
                              <Link
                                href={`/assessments/${asm.id}`}
                                className="inline-flex min-h-[34px] items-center rounded-button border border-line bg-surface px-4 py-1 text-[13px] font-semibold text-ink hover:bg-paper hover:border-line-strong"
                              >
                                Lihat hasil
                              </Link>
                            ) : (
                              <span className="text-[12px] text-ink-soft">
                                Di luar akses
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
