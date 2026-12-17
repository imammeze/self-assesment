import Link from "next/link";
import { requireAdmin } from "@/lib/rbac";
import { formatDateTimeWib } from "@/lib/format";
import { listAuditLogs } from "@/modules/audit-log";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { StateNotice } from "@/components/ui/StateNotice";

interface PageProps {
  searchParams: Promise<{
    page?: string;
    entityType?: string;
    q?: string;
  }>;
}

export default async function AdminAuditLogPage({ searchParams }: PageProps) {
  const user = await requireAdmin();
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const entityType = params.entityType?.trim() || undefined;
  const q = params.q?.trim() || undefined;

  const result = await listAuditLogs(user, {
    page,
    pageSize: 25,
    entityType,
    q,
  });

  const hasFilter = Boolean(entityType || q);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Audit Log Sistem
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Catatan kronologis perubahan penting pada akun, pertanyaan, periode,
          penilaian, evidence, dan temuan.
        </p>
      </div>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-4"
      >
        <div className="min-w-[200px] flex-1 space-y-1">
          <label
            htmlFor="audit-search"
            className="block text-[13px] font-semibold text-ink"
          >
            Cari ringkasan, aksi, atau email
          </label>
          <input
            id="audit-search"
            name="q"
            type="search"
            defaultValue={q ?? ""}
            placeholder="Contoh: PERIOD_OPENED atau admin@"
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-4 py-2 text-[15px] text-ink placeholder:text-ink-soft/75 shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          />
        </div>

        <div className="w-full sm:w-52 space-y-1">
          <label
            htmlFor="audit-entity"
            className="block text-[13px] font-semibold text-ink"
          >
            Jenis entitas
          </label>
          <select
            id="audit-entity"
            name="entityType"
            defaultValue={entityType ?? ""}
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[15px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          >
            <option value="">Semua entitas</option>
            {result.entityTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center rounded-button bg-navy-deep px-5 py-1.5 text-[14px] font-semibold text-white hover:bg-accent cursor-pointer"
          >
            Terapkan filter
          </button>
          {hasFilter ? (
            <Link
              href="/admin/audit-log"
              className="inline-flex min-h-[40px] items-center rounded-button border border-line bg-surface px-4 py-1.5 text-[14px] font-semibold text-ink hover:bg-paper hover:border-line-strong"
            >
              Atur ulang
            </Link>
          ) : null}
        </div>
      </form>

      {result.items.length === 0 ? (
        <StateNotice
          title={hasFilter ? "Tidak ada log yang cocok" : "Belum ada catatan audit log"}
          description={
            hasFilter
              ? "Tidak ditemukan catatan untuk filter yang Anda pilih. Hapus filter atau gunakan kata kunci lain."
              : "Aktivitas login dan perubahan data sistem akan tercatat di sini secara otomatis."
          }
          action={
            hasFilter ? (
              <Link
                href="/admin/audit-log"
                className="text-[14px] font-semibold text-accent underline"
              >
                Tampilkan semua catatan
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="w-full overflow-x-auto rounded-panel border border-line bg-surface">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                  <th className="px-3 py-2.5 whitespace-nowrap">Waktu (WIB)</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Pelaku</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Aksi</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Entitas</th>
                  <th className="px-3 py-2.5">Ringkasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.items.map((item) => (
                  <tr key={item.id} className="hover:bg-paper/60">
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-soft">
                      {formatDateTimeWib(item.createdAt)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="font-semibold text-ink">
                        {item.actor?.name ?? "Sistem"}
                      </span>
                      {item.actorEmail ? (
                        <span className="block text-[12px] text-ink-soft">
                          {item.actorEmail}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[13px] font-semibold text-ink">
                      {item.action}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink-soft">
                      {item.entityType}
                    </td>
                    <td className="px-3 py-2.5 text-ink">{item.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={result.page}
            pageSize={result.pageSize}
            total={result.total}
            basePath="/admin/audit-log"
            query={{ entityType, q }}
          />
        </div>
      )}
    </div>
  );
}
