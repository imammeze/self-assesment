import { requireAdmin } from "@/lib/rbac";
import { listOrganizationHierarchy } from "@/modules/organization";
import { OrganizationManager } from "./OrganizationManager";

// Keputusan layar: Admin meninjau hierarki unit organisasi, menetapkan unit Auditee, serta mengaktifkan atau menonaktifkan unit.
export default async function AdminOrganizationPage() {
  const user = await requireAdmin();
  const units = await listOrganizationHierarchy(user);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Struktur Organisasi
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Kelola hierarki Direktorat, Divisi, dan Departemen (induk opsional),
          serta tentukan unit yang menjadi Auditee. Kode unit dipakai untuk
          memetakan pertanyaan dan impor Excel.
        </p>
      </div>
      <OrganizationManager units={units} />
    </div>
  );
}
