import Link from "next/link";
import { requireAdmin } from "@/lib/rbac";
import { listUsersForAdmin } from "@/modules/users";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { UsersManager } from "./UsersManager";

interface PageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

export default async function AdminUsersPage({ searchParams }: PageProps) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const q = params.q?.trim() || undefined;

  const data = await listUsersForAdmin(admin, { q, page, pageSize: 25 });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Akun & Peran Pengguna
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Kelola akun Admin, Auditee per departemen, dan Auditor beserta
          kompetensi standar ISO.
        </p>
      </div>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4"
      >
        <div className="min-w-[220px] flex-1 space-y-1">
          <label
            htmlFor="user-search"
            className="block text-[13px] font-semibold text-ink"
          >
            Cari nama atau email
          </label>
          <input
            id="user-search"
            name="q"
            type="search"
            defaultValue={q ?? ""}
            className="block w-full min-h-[38px] rounded-control border border-line-strong bg-surface px-3 py-1.5 text-[15px] text-ink"
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-[38px] items-center rounded-control bg-accent px-4 py-1.5 text-[14px] font-semibold text-white hover:bg-accent-strong"
        >
          Cari
        </button>
        {q ? (
          <Link
            href="/admin/users"
            className="inline-flex min-h-[38px] items-center rounded-control border border-line-strong bg-surface px-3 py-1.5 text-[14px] font-semibold text-ink hover:bg-paper"
          >
            Atur ulang
          </Link>
        ) : null}
      </form>

      <UsersManager
        users={data.items}
        orgUnits={data.orgUnits}
        standards={data.standards}
        currentAdminId={admin.id}
      />

      <PaginationBar
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        basePath="/admin/users"
        query={{ q }}
      />
    </div>
  );
}
