import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/rbac";
import {
  ASSESSMENT_STATUS_LABELS,
  ORG_UNIT_TYPE_LABELS,
} from "@/lib/labels";
import { formatDateWib } from "@/lib/format";
import {
  getAuditeeActionLabel,
  getAuditeeContinueHref,
  getAuditeeSessionDetailForUser,
} from "@/modules/reports";
import { AuditeeAssessmentSummaryPanel } from "@/components/charts/AuditeeAssessmentSummaryPanel";
import { DocumentHeaderBlock } from "@/components/ui/DocumentHeaderBlock";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { NeutralMark } from "@/components/ui/StatusMark";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AuditeeSessionDetailPage({ params }: PageProps) {
  const user = await requireAuth();
  const { id } = await params;

  if (user.activeRole !== "AUDITEE") {
    redirect(`/assessments/${id}`);
  }

  const asm = await getAuditeeSessionDetailForUser(user, id);
  if (!asm) {
    notFound();
  }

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
    periodStatus: asm.periodStatus,
    totalQuestions,
    totalAnswered,
    totalWithEvidence,
  });
  const continueHref = getAuditeeContinueHref({
    id: asm.id,
    status: asm.status,
    periodStatus: asm.periodStatus,
    firstIncompleteQuestionId: asm.firstIncompleteQuestionId,
  });

  return (
    <div className="w-full space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-button border border-line bg-surface px-4 py-1.5 text-[13px] font-semibold text-ink transition-colors hover:border-line-strong hover:bg-paper"
        >
          <ArrowLeftIcon size={15} />
          Kembali ke Dashboard
        </Link>
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="font-serif text-[26px] font-semibold text-ink">
              {asm.standardCode} ({asm.standardVersion}) - {asm.departmentCode}
            </h1>
            <p className="mt-1 text-[14px] text-ink-soft">
              Detail sesi self assessment dan kelengkapan jawaban per kategori.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {asm.periodStatus === "CLOSED" ? (
              <NeutralMark>Periode Ditutup</NeutralMark>
            ) : null}
            <NeutralMark emphasized={asm.status === "NEEDS_REVISION"}>
              {ASSESSMENT_STATUS_LABELS[asm.status]}
            </NeutralMark>
          </div>
        </div>
      </div>

      <DocumentHeaderBlock
        items={[
          {
            label: "Periode",
            value:
              asm.periodStatus === "CLOSED"
                ? `${asm.periodName} (Ditutup)`
                : asm.periodName,
          },
          {
            label: "Direktorat / Divisi",
            value: `${asm.directorateName} / ${asm.divisionName}`,
          },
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
            value: [asm.location, asm.room].filter(Boolean).join(" / ") || "-",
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
          periodLabel={asm.periodName}
          summary={asm.resultSummary}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={continueHref}
          className="inline-flex min-h-[40px] items-center rounded-button bg-navy-deep px-5 py-2 text-[14px] font-semibold text-white hover:bg-accent"
        >
          {actionLabel}
        </Link>
        <Link
          href="/dashboard"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-button border border-line bg-surface px-5 py-2 text-[14px] font-semibold text-ink transition-colors hover:border-line-strong hover:bg-paper"
        >
          <ArrowLeftIcon size={15} />
          Kembali ke Dashboard
        </Link>
      </div>
    </div>
  );
}
