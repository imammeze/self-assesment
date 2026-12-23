"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

interface StandardOption {
  id: string;
  code: string;
  name: string;
}

interface CategoryOption {
  id: string;
  standardId: string;
  code: string;
  name: string;
}

interface OrgUnitOption {
  id: string;
  code: string;
  name: string;
}

export function QuestionsFilterBar({
  standards,
  categories,
  orgUnits,
  initialStandardId,
  initialCategoryId,
  initialOrgUnitId,
  initialStatus,
  initialQuery,
  hasFilter,
}: {
  standards: StandardOption[];
  categories: CategoryOption[];
  orgUnits: OrgUnitOption[];
  initialStandardId: string;
  initialCategoryId: string;
  initialOrgUnitId: string;
  initialStatus: string;
  initialQuery: string;
  hasFilter: boolean;
}) {
  const [standardId, setStandardId] = useState(initialStandardId);
  const [categoryId, setCategoryId] = useState(initialCategoryId);

  const categoryGroups = useMemo(() => {
    const targetStandards = standardId
      ? standards.filter((s) => s.id === standardId)
      : standards;

    return targetStandards
      .map((std) => ({
        standard: std,
        items: categories.filter((c) => c.standardId === std.id),
      }))
      .filter((group) => group.items.length > 0);
  }, [categories, standardId, standards]);

  const singleStandardCategories = useMemo(
    () =>
      standardId ? categories.filter((c) => c.standardId === standardId) : [],
    [categories, standardId]
  );

  function handleStandardChange(nextStandardId: string) {
    setStandardId(nextStandardId);
    if (!nextStandardId || !categoryId) return;
    const stillValid = categories.some(
      (c) => c.id === categoryId && c.standardId === nextStandardId
    );
    if (!stillValid) {
      setCategoryId("");
    }
  }

  return (
    <form
      method="get"
      className="grid gap-3 rounded-panel border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6 items-end"
    >
      <div className="space-y-1">
        <label htmlFor="f-std" className="block text-[13px] font-semibold text-ink">
          Standar ISO
        </label>
        <select
          id="f-std"
          name="standardId"
          value={standardId}
          onChange={(e) => handleStandardChange(e.target.value)}
          className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
        >
          <option value="">Semua standar</option>
          {standards.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <label htmlFor="f-cat" className="block text-[13px] font-semibold text-ink">
          Kategori
        </label>
        <select
          id="f-cat"
          name="categoryId"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
        >
          <option value="">Semua kategori</option>
          {standardId
            ? singleStandardCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name}
                </option>
              ))
            : categoryGroups.map((group) => (
                <optgroup key={group.standard.id} label={group.standard.code}>
                  {group.items.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
        </select>
      </div>

      <div className="space-y-1">
        <label htmlFor="f-dept" className="block text-[13px] font-semibold text-ink">
          Unit Auditee
        </label>
        <select
          id="f-dept"
          name="orgUnitId"
          defaultValue={initialOrgUnitId}
          className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
        >
          <option value="">Semua unit</option>
          {orgUnits.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} - {d.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <label htmlFor="f-status" className="block text-[13px] font-semibold text-ink">
          Status
        </label>
        <select
          id="f-status"
          name="status"
          defaultValue={initialStatus}
          className="block w-full min-h-[42px] rounded-input border border-line bg-surface px-3.5 py-2 text-[14px] text-ink shadow-[0_1px_2px_rgba(15,29,51,0.03)] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
        >
          <option value="ACTIVE">Aktif</option>
          <option value="ARCHIVED">Arsip</option>
          <option value="ALL">Semua</option>
        </select>
      </div>

      <div className="space-y-1">
        <label htmlFor="f-q" className="block text-[13px] font-semibold text-ink">
          Kata kunci
        </label>
        <input
          id="f-q"
          name="q"
          type="search"
          defaultValue={initialQuery}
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
  );
}
