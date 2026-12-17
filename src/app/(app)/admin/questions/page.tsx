import Link from "next/link";
import { requireAdmin } from "@/lib/rbac";
import { listQuestionsForAdmin } from "@/modules/questions";
import { PaginationBar } from "@/components/ui/PaginationBar";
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

      <form
        method="get"
        className="grid gap-3 rounded-panel border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6 items-end"
      >
        <div className="space-y-1">
          <label
            htmlFor="f-std"
            className="block text-[13px] font-semibold text-ink"
          >
            Standar ISO
          </label>
          <select
            id="f-std"
            name="standardId"
            defaultValue={params.standardId ?? ""}
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          >
            <option value="">Semua standar</option>
            {data.standards.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="f-cat"
            className="block text-[13px] font-semibold text-ink"
          >
            Kategori
          </label>
          <select
            id="f-cat"
            name="categoryId"
            defaultValue={params.categoryId ?? ""}
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          >
            <option value="">Semua kategori</option>
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} - {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="f-dept"
            className="block text-[13px] font-semibold text-ink"
          >
            Unit Auditee
          </label>
          <select
            id="f-dept"
            name="orgUnitId"
            defaultValue={params.orgUnitId ?? ""}
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          >
            <option value="">Semua unit</option>
            {data.orgUnits.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} - {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="f-status"
            className="block text-[13px] font-semibold text-ink"
          >
            Status
          </label>
          <select
            id="f-status"
            name="status"
            defaultValue={statusParam}
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          >
            <option value="ACTIVE">Aktif</option>
            <option value="ARCHIVED">Arsip</option>
            <option value="ALL">Semua</option>
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="f-q"
            className="block text-[13px] font-semibold text-ink"
          >
            Kata kunci
          </label>
          <input
            id="f-q"
            name="q"
            type="search"
            defaultValue={params.q ?? ""}
            placeholder="Teks atau klausul"
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink placeholder:text-ink-soft/75 shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-button bg-navy-deep px-5 text-[14px] font-semibold text-white hover:bg-accent cursor-pointer"
          >
            Filter
          </button>
          {hasFilter ? (
            <Link
              href="/admin/questions"
              className="inline-flex min-h-[40px] items-center rounded-button border border-line bg-surface px-4 text-[14px] font-semibold text-ink hover:bg-paper hover:border-line-strong"
            >
              Reset
            </Link>
          ) : null}
        </div>
      </form>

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
