import Link from "next/link";
import { requireAuth } from "@/lib/rbac";
import {
  FINDING_FOLLOW_UP_LABELS,
  FINDING_STATUS_LABELS,
  type FindingFollowUpStatusKey,
  type FindingStatusKey,
} from "@/lib/labels";
import { getMaxEvidenceFileSizeMb } from "@/modules/evidence";
import { listFindingsForUser } from "@/modules/findings";
import { PaginationBar } from "@/components/ui/PaginationBar";
import { FindingsWorkspace } from "./FindingsWorkspace";

interface PageProps {
  searchParams: Promise<{
    statusCode?: string;
    followUpStatus?: string;
    overdueOnly?: string;
    standardId?: string;
    page?: string;
  }>;
}

export default async function FindingsPage({ searchParams }: PageProps) {
  const user = await requireAuth();
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);

  const statusCode =
    params.statusCode && params.statusCode in FINDING_STATUS_LABELS
      ? (params.statusCode as FindingStatusKey)
      : undefined;

  const followUpStatus =
    params.followUpStatus && params.followUpStatus in FINDING_FOLLOW_UP_LABELS
      ? (params.followUpStatus as FindingFollowUpStatusKey)
      : undefined;

  const overdueOnly = params.overdueOnly === "1";

  const [data, maxEvidenceFileSizeMb] = await Promise.all([
    listFindingsForUser(user, {
      statusCode,
      followUpStatus,
      overdueOnly,
      standardId: params.standardId || undefined,
      page,
      pageSize: 25,
    }),
    getMaxEvidenceFileSizeMb(),
  ]);

  const hasFilter = Boolean(
    statusCode || followUpStatus || overdueOnly || params.standardId
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Daftar Temuan & Tindak Lanjut
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Pemantauan temuan audit (Compliance 5 sampai Not Compliance 1),
          rencana mitigasi, tenggat perbaikan, dan verifikasi penutupan.
        </p>
      </div>

      <form
        method="get"
        className="grid gap-3 rounded-panel border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5 items-end"
      >
        <div className="space-y-1">
          <label
            htmlFor="ff-std"
            className="block text-[13px] font-semibold text-ink"
          >
            Standar ISO
          </label>
          <select
            id="ff-std"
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
            htmlFor="ff-status"
            className="block text-[13px] font-semibold text-ink"
          >
            Status temuan
          </label>
          <select
            id="ff-status"
            name="statusCode"
            defaultValue={statusCode ?? ""}
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          >
            <option value="">Semua status</option>
            {Object.entries(FINDING_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="ff-follow"
            className="block text-[13px] font-semibold text-ink"
          >
            Status tindak lanjut
          </label>
          <select
            id="ff-follow"
            name="followUpStatus"
            defaultValue={followUpStatus ?? ""}
            className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          >
            <option value="">Semua tahap</option>
            {Object.entries(FINDING_FOLLOW_UP_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <label className="inline-flex min-h-[40px] items-center gap-2 text-[14px] text-ink">
          <input
            type="checkbox"
            name="overdueOnly"
            value="1"
            defaultChecked={overdueOnly}
            className="h-4 w-4 accent-accent"
          />
          Hanya lewat tenggat
        </label>

        <div className="flex gap-2">
          <button
            type="submit"
            className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-button bg-navy-deep px-5 text-[14px] font-semibold text-white hover:bg-accent cursor-pointer"
          >
            Filter
          </button>
          {hasFilter ? (
            <Link
              href="/findings"
              className="inline-flex min-h-[40px] items-center rounded-button border border-line bg-surface px-4 text-[14px] font-semibold text-ink hover:bg-paper hover:border-line-strong"
            >
              Reset
            </Link>
          ) : null}
        </div>
      </form>

      <FindingsWorkspace
        findings={data.items}
        hasFilter={hasFilter}
        maxEvidenceFileSizeMb={maxEvidenceFileSizeMb}
      />

      <PaginationBar
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        basePath="/findings"
        query={{
          statusCode,
          followUpStatus,
          overdueOnly: overdueOnly ? "1" : undefined,
          standardId: params.standardId,
        }}
      />
    </div>
  );
}
