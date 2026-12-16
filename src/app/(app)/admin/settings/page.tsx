import { requireAdmin } from "@/lib/rbac";
import { listAppSettingsForAdmin } from "@/modules/standards";
import { AuditSettingsManager } from "./AuditSettingsManager";

export default async function AdminSettingsPage() {
  const user = await requireAdmin();
  const appSettings = await listAppSettingsForAdmin(user);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Pengaturan Sistem Audit
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Atur batas ukuran berkas evidence dan rentang hari penjadwalan ulang
          otomatis untuk temuan Major N/C.
        </p>
      </div>

      <AuditSettingsManager appSettings={appSettings} />
    </div>
  );
}
