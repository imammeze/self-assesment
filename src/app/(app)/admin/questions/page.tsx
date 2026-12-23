import { requireAdmin } from "@/lib/rbac";
import { listQuestionsForAdmin } from "@/modules/questions";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { QuestionsFilterBar } from "./QuestionsFilterBar";
import { QuestionsManager } from "./QuestionsManager";

interface PageProps {
  searchParams: Promise<{
    standardId?: string;
    categoryId?: string;
    orgUnitId?: string;
    status?: string;
    q?: string;
    page?: string;
  }>;
}

export default async function AdminQuestionsPage({ searchParams }: PageProps) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const statusParam =
    params.status === "ARCHIVED" || params.status === "ALL"
      ? params.status
      : "ACTIVE";

  const data = await listQuestionsForAdmin(admin, {
    standardId: params.standardId || undefined,
    categoryId: params.categoryId || undefined,
    orgUnitId: params.orgUnitId || undefined,
    status: statusParam,
    q: params.q?.trim() || undefined,
    page,
    pageSize: 25,
  });

  const hasFilter = Boolean(
    params.standardId ||
      params.categoryId ||
      params.orgUnitId ||
      params.q ||
      statusParam !== "ACTIVE"
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Bank Pertanyaan
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Kelola pertanyaan per standar ISO, kategori, klausul, pilihan jawaban,
          bobot, target departemen, serta impor dari berkas Excel.
        </p>
      </div>

      <QuestionsFilterBar
        key={`${params.standardId ?? ""}-${params.categoryId ?? ""}-${params.orgUnitId ?? ""}-${statusParam}-${params.q ?? ""}`}
        standards={data.standards}
        categories={data.categories}
        orgUnits={data.orgUnits}
        initialStandardId={params.standardId ?? ""}
        initialCategoryId={params.categoryId ?? ""}
        initialOrgUnitId={params.orgUnitId ?? ""}
        initialStatus={statusParam}
        initialQuery={params.q ?? ""}
        hasFilter={hasFilter}
      />

      <QuestionsManager
        questions={data.items}
        standards={data.standards}
        categories={data.categories}
        clauses={data.clauses}
        orgUnits={data.orgUnits}
        hasFilter={hasFilter}
        unusedFilteredCount={data.unusedFilteredCount}
        activeFilter={{
          standardId: params.standardId || undefined,
          categoryId: params.categoryId || undefined,
          orgUnitId: params.orgUnitId || undefined,
          status: statusParam,
          q: params.q?.trim() || undefined,
        }}
      />

      <PaginationBar
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        basePath="/admin/questions"
        query={{
          standardId: params.standardId,
          categoryId: params.categoryId,
          orgUnitId: params.orgUnitId,
          status: statusParam,
          q: params.q,
        }}
      />
    </div>
  );
}
