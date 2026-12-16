import { requireAdmin } from "@/lib/rbac";
import { listFindingCriteriaForAdmin } from "@/modules/standards";
import { FindingCriteriaManager } from "./FindingCriteriaManager";

export default async function AdminFindingCriteriaPage() {
  const user = await requireAdmin();
  const findingStatuses = await listFindingCriteriaForAdmin(user);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Legenda Poin & Kriteria Temuan (5/4/3/2/1)
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Digunakan Auditor sebagai acuan saat menetapkan status temuan secara
          manual. Poin ini terpisah dari nilai pilihan jawaban.
        </p>
      </div>

      <FindingCriteriaManager findingStatuses={findingStatuses} />
    </div>
  );
}
