import Link from "next/link";
import { formatInteger } from "@/lib/format";

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  query?: Record<string, string | undefined>;
}

function buildHref(
  basePath: string,
  query: Record<string, string | undefined>,
  targetPage: number
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value && value.length > 0 && key !== "page") {
      params.set(key, value);
    }
  }
  if (targetPage > 1) {
    params.set("page", String(targetPage));
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function PaginationBar({
  page,
  pageSize,
  total,
  basePath,
  query = {},
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <nav
      aria-label="Navigasi halaman"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-[13px] text-ink-soft"
    >
      <p className="tabular-nums">
        Menampilkan {formatInteger(start)} sampai {formatInteger(end)} dari{" "}
        {formatInteger(total)} data (halaman {formatInteger(page)} dari{" "}
        {formatInteger(totalPages)}).
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link
            href={buildHref(basePath, query, page - 1)}
            className="inline-flex min-h-[36px] items-center rounded-button border border-line bg-surface px-4 py-1 font-semibold text-ink hover:bg-paper hover:border-line-strong"
          >
            Sebelumnya
          </Link>
        ) : (
          <span className="inline-flex min-h-[36px] items-center rounded-button border border-line bg-paper px-4 py-1 text-ink-soft/60">
            Sebelumnya
          </span>
        )}
        {page < totalPages ? (
          <Link
            href={buildHref(basePath, query, page + 1)}
            className="inline-flex min-h-[36px] items-center rounded-button border border-line bg-surface px-4 py-1 font-semibold text-ink hover:bg-paper hover:border-line-strong"
          >
            Berikutnya
          </Link>
        ) : (
          <span className="inline-flex min-h-[36px] items-center rounded-button border border-line bg-paper px-4 py-1 text-ink-soft/60">
            Berikutnya
          </span>
        )}
      </div>
    </nav>
  );
}
