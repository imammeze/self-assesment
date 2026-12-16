import Link from "next/link";
import { requireAuth } from "@/lib/rbac";
import { ASSESSMENT_STATUS_LABELS } from "@/lib/labels";
import { formatDateWib } from "@/lib/format";
import { listAuditorReviewQueue } from "@/modules/assessments";
import { NeutralMark } from "@/components/ui/StatusMark";
import { StateNotice } from "@/components/ui/StateNotice";

export default async function AuditorReviewQueuePage() {
  const user = await requireAuth();
  const queue = await listAuditorReviewQueue(user);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Antrean Tinjauan Auditor
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Diurutkan menurut jadwal audit. Klik Buka lembar untuk memeriksa
          evidence, memvalidasi nilai, dan menetapkan status temuan.
        </p>
      </div>

      {queue.length === 0 ? (
        <StateNotice
          title="Belum ada penugasan tinjauan"
          description="Anda belum ditugaskan sebagai Auditor pada periode aktif, atau belum ada assessment yang masuk antrean."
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
        <div className="overflow-x-auto rounded-panel border border-line bg-surface">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                <th className="px-3 py-2.5">Departemen</th>
                <th className="px-3 py-2.5">Standar & Periode</th>
                <th className="px-3 py-2.5">Jadwal Audit</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Menunggu Tinjauan</th>
                <th className="px-3 py-2.5">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {queue.map((item) => (
                <tr key={item.id} className="hover:bg-paper/60">
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-ink tabular-nums">
                      {item.departmentCode}
                    </span>{" "}
                    <span>{item.departmentName}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-ink">
                      {item.standardCode}
                    </span>
                    <span className="block text-[12px] text-ink-soft">
                      {item.periodName}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums text-ink-soft">
                    {item.auditDate ? formatDateWib(item.auditDate) : "Belum dijadwalkan"}
                    {item.auditTimeSlot ? (
                      <span className="block text-[12px]">{item.auditTimeSlot}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5">
                    <NeutralMark
                      emphasized={
                        item.status === "SUBMITTED" || item.status === "IN_REVIEW"
                      }
                    >
                      {ASSESSMENT_STATUS_LABELS[item.status]}
                    </NeutralMark>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">
                    <span className="font-semibold text-ink">
                      {item.pendingReviewCount}
                    </span>{" "}
                    <span className="text-ink-soft">
                      dari {item.totalQuestions} butir
                    </span>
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
    </div>
  );
}
