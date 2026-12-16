import { requireAdmin } from "@/lib/rbac";
import { listPeriodsForAdmin } from "@/modules/periods";
import { PeriodsManager } from "./PeriodsManager";

export default async function AdminPeriodsPage() {
  const admin = await requireAdmin();
  const { periods, standards, auditors } = await listPeriodsForAdmin(admin);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Periode & Penugasan Audit
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Buat periode self assessment, lakukan snapshot pertanyaan saat periode
          dibuka, dan tugaskan auditor beserta jadwal audit tiap departemen.
        </p>
      </div>
      <PeriodsManager
        periods={periods}
        standards={standards}
        auditors={auditors}
      />
    </div>
  );
}
