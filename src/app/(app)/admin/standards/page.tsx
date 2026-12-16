import { requireAdmin } from "@/lib/rbac";
import { listStandardsStructureOnly } from "@/modules/standards";
import { StandardsManager } from "./StandardsManager";

export default async function AdminStandardsPage() {
  const user = await requireAdmin();
  const standards = await listStandardsStructureOnly(user);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Daftar Standar ISO, Kategori & Klausul
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Kelola daftar standar ISO serta struktur kategori dan klausul untuk
          masing-masing standar.
        </p>
      </div>

      <StandardsManager standards={standards} />
    </div>
  );
}
