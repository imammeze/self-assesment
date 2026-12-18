import Link from "next/link";
import { requireAuth } from "@/lib/rbac";
import { getAssessmentDetailForUser } from "@/modules/assessments";
import { getMaxEvidenceFileSizeMb } from "@/modules/evidence";
import { listFindingStatusConfigs } from "@/modules/standards";
import { StateNotice } from "@/components/ui/StateNotice";
import { AssessmentWorkpaper } from "./AssessmentWorkpaper";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AssessmentDetailPage({ params }: PageProps) {
  const user = await requireAuth();
  const { id } = await params;

  const [detail, findingCriteria, maxEvidenceFileSizeMb] = await Promise.all([
    getAssessmentDetailForUser(user, id),
    listFindingStatusConfigs(),
    getMaxEvidenceFileSizeMb(),
  ]);

  if (!detail) {
    return (
      <StateNotice
        tone="error"
        title="Assessment tidak ditemukan atau di luar lingkup akses Anda"
        description="Pastikan tautan assessment benar dan akun Anda terdaftar sebagai Auditee departemen terkait, Auditor penugasan, atau Admin."
        action={
          <Link
            href="/dashboard"
            className="text-[14px] font-semibold text-accent underline"
          >
            Kembali ke Dashboard
          </Link>
        }
      />
    );
  }

  return (
    <AssessmentWorkpaper
      detail={detail}
      maxEvidenceFileSizeMb={maxEvidenceFileSizeMb}
      findingCriteria={findingCriteria.map((c) => ({
        code: c.code,
        label: c.label,
        point: c.point,
        definition: c.definition,
        requiredAction: c.requiredAction,
        requiresNca: c.requiresNca,
        requiresReAudit: c.requiresReAudit,
      }))}
    />
  );
}
