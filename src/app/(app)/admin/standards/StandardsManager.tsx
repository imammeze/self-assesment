"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select } from "@/components/ui/Field";
import { NeutralMark } from "@/components/ui/StatusMark";
import {
  bulkDeleteClausesAction,
  createCategoryAction,
  createClauseAction,
  createStandardAction,
  deleteCategoryAction,
  deleteClauseAction,
  deleteStandardAction,
  updateCategoryAction,
  updateClauseAction,
  updateStandardAction,
} from "@/modules/standards/actions";
import {
  getCategoryDeleteBlockReason,
  getClauseDeleteBlockReason,
  getStandardDeleteBlockReason,
} from "@/modules/standards/delete-guard";

interface ClauseItem {
  id: string;
  standardId: string;
  categoryId: string;
  parentId: string | null;
  code: string;
  title: string;
  sortOrder: number;
  status: "ACTIVE" | "ARCHIVED";
  parent: { id: string; code: string } | null;
  _count: { questions: number; children: number };
}

interface CategoryItem {
  id: string;
  standardId: string;
  code: string;
  name: string;
  sortOrder: number;
  status: "ACTIVE" | "ARCHIVED";
  _count: { questions: number; clauses: number };
  clauses: ClauseItem[];
}

interface StandardItem {
  id: string;
  code: string;
  name: string;
  version: string;
  description: string | null;
  isActive: boolean;
  categories: CategoryItem[];
  _count: {
    questions: number;
    assessments: number;
    categories: number;
    clauses: number;
    periodStandards: number;
  };
}

interface DeleteConfirmationTarget {
  kind: "STANDARD" | "CATEGORY" | "CLAUSE";
  id: string;
  title: string;
  label: string;
  blockReason: string | null;
}

export function StandardsManager({
  standards,
}: {
  standards: StandardItem[];
}) {
  const router = useRouter();
  const [selectedStandardId, setSelectedStandardId] = useState<string>(
    standards[0]?.id ?? ""
  );
  const [message, setMessage] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Dialog tambah standar
  const [createStandardOpen, setCreateStandardOpen] = useState(false);
  const [stdCode, setStdCode] = useState("");
  const [stdName, setStdName] = useState("");
  const [stdVersion, setStdVersion] = useState("");
  const [stdDesc, setStdDesc] = useState("");

  // Dialog ubah standar
  const [editingStandard, setEditingStandard] = useState<StandardItem | null>(
    null
  );
  const [editStdCode, setEditStdCode] = useState("");
  const [editStdName, setEditStdName] = useState("");
  const [editStdVersion, setEditStdVersion] = useState("");
  const [editStdDesc, setEditStdDesc] = useState("");

  // Form tambah kategori
  const [catCode, setCatCode] = useState("");
  const [catName, setCatName] = useState("");
  const [catOrder, setCatOrder] = useState("1");

  // Dialog ubah kategori
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(
    null
  );
  const [editCatCode, setEditCatCode] = useState("");
  const [editCatName, setEditCatName] = useState("");
  const [editCatOrder, setEditCatOrder] = useState("0");

  // Form tambah klausul
  const [clauseCategoryId, setClauseCategoryId] = useState("");
  const [clauseParentId, setClauseParentId] = useState("");
  const [clauseCode, setClauseCode] = useState("");
  const [clauseTitle, setClauseTitle] = useState("");
  const [clauseOrder, setClauseOrder] = useState("1");

  // Dialog ubah klausul
  const [editingClause, setEditingClause] = useState<ClauseItem | null>(null);
  const [editClauseCategoryId, setEditClauseCategoryId] = useState("");
  const [editClauseParentId, setEditClauseParentId] = useState("");
  const [editClauseCode, setEditClauseCode] = useState("");
  const [editClauseTitle, setEditClauseTitle] = useState("");
  const [editClauseOrder, setEditClauseOrder] = useState("0");

  // Dialog konfirmasi hapus satuan & massal
  const [confirmDelete, setConfirmDelete] =
    useState<DeleteConfirmationTarget | null>(null);
  const [selectedClauseIds, setSelectedClauseIds] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const activeStandard =
    standards.find((s) => s.id === selectedStandardId) ?? standards[0] ?? null;

  const allClausesInStandard = activeStandard
    ? activeStandard.categories.flatMap((c) => c.clauses)
    : [];

  const selectableClauseIdsInStandard = allClausesInStandard
    .filter((cl) => cl._count.questions === 0)
    .map((cl) => cl.id);
  const visibleSelectedClauseIds = selectedClauseIds.filter((id) =>
    selectableClauseIdsInStandard.includes(id)
  );

  function runAction(
    fn: () => Promise<{ ok: boolean; error?: string }>,
    successText: string,
    onSuccess?: () => void
  ) {
    setMessage(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        setMessage({
          tone: "err",
          text: res.error ?? "Gagal menyimpan perubahan.",
        });
        return;
      }
      setMessage({ tone: "ok", text: successText });
      onSuccess?.();
      router.refresh();
    });
  }

  function openCreateStandardDialog() {
    setStdCode("");
    setStdName("");
    setStdVersion("");
    setStdDesc("");
    setCreateStandardOpen(true);
  }

  function handleCreateStandard(e: FormEvent) {
    e.preventDefault();
    runAction(
      () =>
        createStandardAction({
          code: stdCode,
          name: stdName,
          version: stdVersion,
          description: stdDesc,
        }),
      `Standar ${stdCode.toUpperCase()} berhasil ditambahkan.`,
      () => {
        setStdCode("");
        setStdName("");
        setStdVersion("");
        setStdDesc("");
        setCreateStandardOpen(false);
      }
    );
  }

  function openEditStandardDialog(std: StandardItem) {
    setEditingStandard(std);
    setEditStdCode(std.code);
    setEditStdName(std.name);
    setEditStdVersion(std.version);
    setEditStdDesc(std.description ?? "");
  }

  function handleUpdateStandard(e: FormEvent) {
    e.preventDefault();
    if (!editingStandard) return;
    runAction(
      () =>
        updateStandardAction({
          id: editingStandard.id,
          code: editStdCode,
          name: editStdName,
          version: editStdVersion,
          description: editStdDesc,
          isActive: editingStandard.isActive,
        }),
      `Standar ${editStdCode.toUpperCase()} (${editStdVersion}) berhasil diperbarui.`,
      () => {
        setEditingStandard(null);
      }
    );
  }

  function handleCreateCategory(e: FormEvent) {
    e.preventDefault();
    if (!activeStandard) return;
    runAction(
      () =>
        createCategoryAction({
          standardId: activeStandard.id,
          code: catCode,
          name: catName,
          sortOrder: Number(catOrder) || 0,
        }),
      `Kategori ${catCode} berhasil ditambahkan.`,
      () => {
        setCatCode("");
        setCatName("");
      }
    );
  }

  function handleCreateClause(e: FormEvent) {
    e.preventDefault();
    if (!activeStandard) return;
    const chosenCategory =
      clauseCategoryId || activeStandard.categories[0]?.id || "";
    runAction(
      () =>
        createClauseAction({
          standardId: activeStandard.id,
          categoryId: chosenCategory,
          parentId: clauseParentId || null,
          code: clauseCode,
          title: clauseTitle,
          sortOrder: Number(clauseOrder) || 0,
        }),
      `Klausul ${clauseCode} berhasil ditambahkan.`,
      () => {
        setClauseCode("");
        setClauseTitle("");
        setClauseParentId("");
      }
    );
  }

  function openEditCategoryDialog(cat: CategoryItem) {
    setEditingCategory(cat);
    setEditCatCode(cat.code);
    setEditCatName(cat.name);
    setEditCatOrder(String(cat.sortOrder));
  }

  function handleUpdateCategory(e: FormEvent) {
    e.preventDefault();
    if (!editingCategory) return;
    runAction(
      () =>
        updateCategoryAction({
          id: editingCategory.id,
          standardId: editingCategory.standardId,
          code: editCatCode,
          name: editCatName,
          sortOrder: Number(editCatOrder) || 0,
          status: editingCategory.status,
        }),
      `Kategori ${editCatCode} - ${editCatName} berhasil diperbarui.`,
      () => {
        setEditingCategory(null);
      }
    );
  }

  function openEditClauseDialog(cl: ClauseItem) {
    setEditingClause(cl);
    setEditClauseCategoryId(cl.categoryId);
    setEditClauseParentId(cl.parentId ?? "");
    setEditClauseCode(cl.code);
    setEditClauseTitle(cl.title);
    setEditClauseOrder(String(cl.sortOrder));
  }

  function handleUpdateClause(e: FormEvent) {
    e.preventDefault();
    if (!editingClause) return;
    runAction(
      () =>
        updateClauseAction({
          id: editingClause.id,
          standardId: editingClause.standardId,
          categoryId: editClauseCategoryId,
          parentId: editClauseParentId || null,
          code: editClauseCode,
          title: editClauseTitle,
          sortOrder: Number(editClauseOrder) || 0,
          status: editingClause.status,
        }),
      `Klausul ${editClauseCode} berhasil diperbarui.`,
      () => {
        setEditingClause(null);
      }
    );
  }

  function handleConfirmDelete() {
    if (!confirmDelete || confirmDelete.blockReason) return;
    const target = confirmDelete;
    const actionMap = {
      STANDARD: () => deleteStandardAction({ id: target.id }),
      CATEGORY: () => deleteCategoryAction({ id: target.id }),
      CLAUSE: () => deleteClauseAction({ id: target.id }),
    };
    runAction(
      actionMap[target.kind],
      `${target.label} berhasil dihapus.`,
      () => {
        setConfirmDelete(null);
        if (target.kind === "STANDARD" && selectedStandardId === target.id) {
          const next = standards.find((s) => s.id !== target.id);
          setSelectedStandardId(next?.id ?? "");
        }
        if (target.kind === "CLAUSE") {
          setSelectedClauseIds((prev) => prev.filter((id) => id !== target.id));
        }
      }
    );
  }

  function toggleSelectClause(clauseId: string) {
    setSelectedClauseIds((prev) =>
      prev.includes(clauseId)
        ? prev.filter((id) => id !== clauseId)
        : [...prev, clauseId]
    );
  }

  function toggleSelectCategoryClauses(categoryClauses: ClauseItem[]) {
    const selectableIds = categoryClauses
      .filter((cl) => cl._count.questions === 0)
      .map((cl) => cl.id);
    if (selectableIds.length === 0) return;

    const allSelected = selectableIds.every((id) =>
      visibleSelectedClauseIds.includes(id)
    );
    if (allSelected) {
      setSelectedClauseIds((prev) =>
        prev.filter((id) => !selectableIds.includes(id))
      );
    } else {
      setSelectedClauseIds((prev) =>
        Array.from(new Set([...prev, ...selectableIds]))
      );
    }
  }

  function handleConfirmBulkDeleteClauses() {
    if (visibleSelectedClauseIds.length === 0) return;
    setMessage(null);
    startTransition(async () => {
      const res = await bulkDeleteClausesAction({
        ids: visibleSelectedClauseIds,
      });
      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        setBulkDeleteOpen(false);
        return;
      }
      const skipNote =
        res.data.skippedUsedCount > 0
          ? ` (${res.data.skippedUsedCount} klausul dilewati karena masih memiliki sub-klausul atau pertanyaan)`
          : "";
      setMessage({
        tone: "ok",
        text: `${res.data.deletedCount} klausul berhasil dihapus.${skipNote}`,
      });
      setSelectedClauseIds([]);
      setBulkDeleteOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {message ? (
        <div
          role={message.tone === "err" ? "alert" : "status"}
          className={`rounded-control border px-4 py-2.5 text-[14px] ${
            message.tone === "err"
              ? "border-danger bg-status-major-bg/50 text-danger"
              : "border-success-text/40 bg-status-compliance-bg text-success-text"
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex flex-wrap gap-2">
          {standards.map((std) => {
            const selected = activeStandard?.id === std.id;
            return (
              <button
                key={std.id}
                type="button"
                onClick={() => {
                  setSelectedStandardId(std.id);
                  setClauseCategoryId(std.categories[0]?.id ?? "");
                  setSelectedClauseIds([]);
                }}
                className={`rounded-button border px-4 py-1.5 text-[14px] font-semibold transition-colors duration-100 cursor-pointer ${
                  selected
                    ? "border-navy-deep bg-navy-deep text-white"
                    : "border-line bg-surface text-ink hover:bg-paper hover:border-line-strong"
                }`}
              >
                {std.code} ({std.version})
              </button>
            );
          })}
        </div>

        <Button
          variant="primary"
          size="sm"
          disabled={isPending}
          onClick={openCreateStandardDialog}
        >
          Tambah standar ISO
        </Button>
      </div>

      {activeStandard ? (
        <div className="space-y-5 rounded-panel border border-line bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-[20px] font-semibold text-ink">
                  {activeStandard.code}: {activeStandard.name}
                </h2>
                <NeutralMark emphasized={activeStandard.isActive}>
                  {activeStandard.isActive ? "Aktif" : "Nonaktif"}
                </NeutralMark>
              </div>
              <p className="mt-1 text-[13px] text-ink-soft">
                Versi {activeStandard.version}. {activeStandard.description ?? ""}
              </p>
              <p className="mt-1 text-[13px] text-ink-soft tabular-nums">
                {activeStandard.categories.length} kategori,{" "}
                {activeStandard._count.questions} pertanyaan,{" "}
                {activeStandard._count.assessments} assessment.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={isPending}
                onClick={() => openEditStandardDialog(activeStandard)}
              >
                Ubah standar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={isPending}
                onClick={() =>
                  runAction(
                    () =>
                      updateStandardAction({
                        id: activeStandard.id,
                        code: activeStandard.code,
                        name: activeStandard.name,
                        version: activeStandard.version,
                        description: activeStandard.description ?? "",
                        isActive: !activeStandard.isActive,
                      }),
                    `Status standar ${activeStandard.code} diperbarui.`
                  )
                }
              >
                {activeStandard.isActive ? "Nonaktifkan standar" : "Aktifkan standar"}
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={isPending}
                onClick={() =>
                  setConfirmDelete({
                    kind: "STANDARD",
                    id: activeStandard.id,
                    title: "Hapus Standar ISO",
                    label: `Standar ${activeStandard.code} (${activeStandard.version})`,
                    blockReason: getStandardDeleteBlockReason({
                      categoriesCount: activeStandard._count.categories,
                      clausesCount: activeStandard._count.clauses,
                      questionsCount: activeStandard._count.questions,
                      assessmentsCount: activeStandard._count.assessments,
                      periodStandardsCount:
                        activeStandard._count.periodStandards,
                    }),
                  })
                }
              >
                Hapus standar
              </Button>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleCreateCategory}
              className="space-y-3 rounded-control border border-line bg-paper p-4"
            >
              <p className="text-[14px] font-semibold text-ink">
                Tambah Kategori pada {activeStandard.code}
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field id="cat-code" label="Kode" required>
                  <Input
                    id="cat-code"
                    value={catCode}
                    onChange={(e) => setCatCode(e.target.value)}
                    placeholder="4"
                    required
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field id="cat-name" label="Nama kategori" required>
                    <Input
                      id="cat-name"
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      placeholder="Context of the Organization"
                      required
                    />
                  </Field>
                </div>
              </div>
              <div className="flex items-end gap-3">
                <div className="w-28">
                  <Field id="cat-order" label="Urutan">
                    <Input
                      id="cat-order"
                      type="number"
                      min={0}
                      value={catOrder}
                      onChange={(e) => setCatOrder(e.target.value)}
                    />
                  </Field>
                </div>
                <Button type="submit" variant="primary" size="sm" disabled={isPending}>
                  Simpan kategori
                </Button>
              </div>
            </form>

            <form
              onSubmit={handleCreateClause}
              className="space-y-3 rounded-control border border-line bg-paper p-4"
            >
              <p className="text-[14px] font-semibold text-ink">
                Tambah Klausul pada {activeStandard.code}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="clause-cat" label="Kategori" required>
                  <Select
                    id="clause-cat"
                    value={clauseCategoryId || activeStandard.categories[0]?.id || ""}
                    onChange={(e) => setClauseCategoryId(e.target.value)}
                    required
                  >
                    <option value="">Pilih kategori</option>
                    {activeStandard.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} - {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field id="clause-parent" label="Induk klausul (opsional)">
                  <Select
                    id="clause-parent"
                    value={clauseParentId}
                    onChange={(e) => setClauseParentId(e.target.value)}
                  >
                    <option value="">Tanpa induk</option>
                    {allClausesInStandard.map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.code} - {cl.title}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field id="clause-code" label="No. klausul" required>
                  <Input
                    id="clause-code"
                    value={clauseCode}
                    onChange={(e) => setClauseCode(e.target.value)}
                    placeholder="4.1"
                    required
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field id="clause-title" label="Judul klausul" required>
                    <Input
                      id="clause-title"
                      value={clauseTitle}
                      onChange={(e) => setClauseTitle(e.target.value)}
                      placeholder="Memahami organisasi dan konteksnya"
                      required
                    />
                  </Field>
                </div>
                <Field id="clause-order" label="Urutan">
                  <Input
                    id="clause-order"
                    type="number"
                    min={0}
                    value={clauseOrder}
                    onChange={(e) => setClauseOrder(e.target.value)}
                  />
                </Field>
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isPending || activeStandard.categories.length === 0}
              >
                Simpan klausul
              </Button>
            </form>
          </div>

          {activeStandard.categories.length === 0 ? (
            <p className="text-[14px] text-ink-soft">
              Belum ada kategori pada standar {activeStandard.code}. Tambahkan
              kategori di atas atau impor dari berkas Excel pada halaman Bank
              Pertanyaan.
            </p>
          ) : (
            <div className="space-y-4">
              {visibleSelectedClauseIds.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-danger/30 bg-status-major-bg/25 px-4 py-2.5">
                  <p className="text-[13px] font-semibold text-ink tabular-nums">
                    {visibleSelectedClauseIds.length} klausul dipilih untuk dihapus
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isPending}
                      onClick={() => setSelectedClauseIds([])}
                      className="px-3 py-1 md:min-h-[30px] text-[12px]"
                    >
                      Batal pilih
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={isPending}
                      onClick={() => setBulkDeleteOpen(true)}
                      className="px-3 py-1 md:min-h-[30px] text-[12px]"
                    >
                      Hapus terpilih ({visibleSelectedClauseIds.length})
                    </Button>
                  </div>
                </div>
              ) : null}

              {activeStandard.categories.map((cat) => {
                const selectableInCat = cat.clauses.filter(
                  (cl) => cl._count.questions === 0
                );
                const allCatSelected =
                  selectableInCat.length > 0 &&
                  selectableInCat.every((cl) =>
                    visibleSelectedClauseIds.includes(cl.id)
                  );
                return (
                <div
                  key={cat.id}
                  className="rounded-control border border-line bg-surface"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink tabular-nums">
                        {cat.code}
                      </span>
                      <span className="font-semibold text-ink">{cat.name}</span>
                      <span className="text-[12px] text-ink-soft tabular-nums">
                        ({cat._count.clauses} klausul, {cat._count.questions}{" "}
                        pertanyaan)
                      </span>
                      {cat.status === "ARCHIVED" ? (
                        <NeutralMark>Diarsipkan</NeutralMark>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isPending}
                        onClick={() => openEditCategoryDialog(cat)}
                        className="px-3 py-1 md:min-h-[30px] text-[12px]"
                      >
                        Ubah
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isPending}
                        onClick={() =>
                          runAction(
                            () =>
                              updateCategoryAction({
                                id: cat.id,
                                standardId: cat.standardId,
                                code: cat.code,
                                name: cat.name,
                                sortOrder: cat.sortOrder,
                                status:
                                  cat.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE",
                              }),
                            `Status kategori ${cat.name} diperbarui.`
                          )
                        }
                        className="px-3 py-1 md:min-h-[30px] text-[12px]"
                      >
                        {cat.status === "ACTIVE" ? "Arsipkan" : "Aktifkan kembali"}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={isPending}
                        onClick={() =>
                          setConfirmDelete({
                            kind: "CATEGORY",
                            id: cat.id,
                            title: "Hapus Kategori",
                            label: `Kategori ${cat.code} - ${cat.name}`,
                            blockReason: getCategoryDeleteBlockReason({
                              clausesCount: cat._count.clauses,
                              questionsCount: cat._count.questions,
                            }),
                          })
                        }
                        className="px-3 py-1 md:min-h-[30px] text-[12px]"
                      >
                        Hapus
                      </Button>
                    </div>
                  </div>
                  {cat.clauses.length === 0 ? (
                    <p className="px-4 py-3 text-[13px] text-ink-soft">
                      Belum ada klausul di kategori ini.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-[14px]">
                        <thead>
                          <tr className="border-b border-line text-[12px] text-ink-soft">
                            <th className="px-3 py-2 w-10">
                              <input
                                type="checkbox"
                                aria-label={`Pilih semua klausul yang dapat dihapus pada ${cat.name}`}
                                checked={allCatSelected}
                                disabled={selectableInCat.length === 0 || isPending}
                                onChange={() =>
                                  toggleSelectCategoryClauses(cat.clauses)
                                }
                                className="h-4 w-4 accent-accent cursor-pointer disabled:cursor-not-allowed"
                              />
                            </th>
                            <th className="px-3 py-2 w-24 whitespace-nowrap">Klausul</th>
                            <th className="px-3 py-2 min-w-[220px]">Judul</th>
                            <th className="px-3 py-2 w-20 whitespace-nowrap">Induk</th>
                            <th className="px-3 py-2 w-24 whitespace-nowrap">Pertanyaan</th>
                            <th className="px-3 py-2 w-28 whitespace-nowrap">Status</th>
                            <th className="px-3 py-2 w-1 whitespace-nowrap">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {cat.clauses.map((cl) => {
                            const hasQuestions = cl._count.questions > 0;
                            const isChecked = visibleSelectedClauseIds.includes(
                              cl.id
                            );
                            return (
                            <tr
                              key={cl.id}
                              className={isChecked ? "bg-heat-0/40" : undefined}
                            >
                              <td className="px-3 py-2.5">
                                <input
                                  type="checkbox"
                                  aria-label={`Pilih klausul ${cl.code}`}
                                  checked={isChecked}
                                  disabled={hasQuestions || isPending}
                                  title={
                                    hasQuestions
                                      ? "Tidak dapat dihapus karena masih dipakai oleh pertanyaan"
                                      : cl._count.children > 0
                                        ? "Memiliki sub-klausul; hanya terhapus jika sub-klausulnya ikut dipilih"
                                        : "Pilih klausul untuk dihapus"
                                  }
                                  onChange={() => toggleSelectClause(cl.id)}
                                  className="h-4 w-4 accent-accent cursor-pointer disabled:cursor-not-allowed"
                                />
                              </td>
                              <td className="px-3 py-2.5 font-semibold tabular-nums whitespace-nowrap">
                                {cl.code}
                              </td>
                              <td className="px-3 py-2.5">{cl.title}</td>
                              <td className="px-3 py-2.5 tabular-nums text-ink-soft whitespace-nowrap">
                                {cl.parent?.code ?? "-"}
                              </td>
                              <td className="px-3 py-2.5 tabular-nums whitespace-nowrap">
                                {cl._count.questions}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <NeutralMark emphasized={cl.status === "ACTIVE"}>
                                  {cl.status === "ACTIVE" ? "Aktif" : "Diarsipkan"}
                                </NeutralMark>
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={isPending}
                                    onClick={() => openEditClauseDialog(cl)}
                                    className="px-3 py-1 md:min-h-[30px] text-[12px]"
                                  >
                                    Ubah
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={isPending}
                                    onClick={() =>
                                      runAction(
                                        () =>
                                          updateClauseAction({
                                            id: cl.id,
                                            standardId: cl.standardId,
                                            categoryId: cl.categoryId,
                                            parentId: cl.parentId,
                                            code: cl.code,
                                            title: cl.title,
                                            sortOrder: cl.sortOrder,
                                            status:
                                              cl.status === "ACTIVE"
                                                ? "ARCHIVED"
                                                : "ACTIVE",
                                          }),
                                        `Status klausul ${cl.code} diperbarui.`
                                      )
                                    }
                                    className="px-3 py-1 md:min-h-[30px] text-[12px]"
                                  >
                                    {cl.status === "ACTIVE"
                                      ? "Arsipkan"
                                      : "Aktifkan"}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={isPending}
                                    onClick={() =>
                                      setConfirmDelete({
                                        kind: "CLAUSE",
                                        id: cl.id,
                                        title: "Hapus Klausul",
                                        label: `Klausul ${cl.code} - ${cl.title}`,
                                        blockReason:
                                          getClauseDeleteBlockReason({
                                            childrenCount: cl._count.children,
                                            questionsCount: cl._count.questions,
                                          }),
                                      })
                                    }
                                    className="px-3 py-1 md:min-h-[30px] text-[12px]"
                                  >
                                    Hapus
                                  </Button>
                                </div>
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      <Dialog
        open={createStandardOpen}
        onOpenChange={(open) => {
          if (!isPending) setCreateStandardOpen(open);
        }}
        title="Tambah Standar ISO Baru"
        description="Tambahkan standar ISO baru beserta kode, nama, dan versi / tahunnya."
      >
        <form onSubmit={handleCreateStandard} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="std-code" label="Kode standar" required>
              <Input
                id="std-code"
                value={stdCode}
                onChange={(e) => setStdCode(e.target.value)}
                placeholder="ISO-22301"
                disabled={isPending}
                required
              />
            </Field>
            <Field id="std-version" label="Versi / tahun" required>
              <Input
                id="std-version"
                value={stdVersion}
                onChange={(e) => setStdVersion(e.target.value)}
                placeholder="2019"
                disabled={isPending}
                required
              />
            </Field>
          </div>
          <Field id="std-name" label="Nama standar" required>
            <Input
              id="std-name"
              value={stdName}
              onChange={(e) => setStdName(e.target.value)}
              placeholder="Business Continuity Management"
              disabled={isPending}
              required
            />
          </Field>
          <Field id="std-desc" label="Keterangan singkat">
            <Input
              id="std-desc"
              value={stdDesc}
              onChange={(e) => setStdDesc(e.target.value)}
              placeholder="Opsional"
              disabled={isPending}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => setCreateStandardOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan standar"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editingStandard !== null}
        onOpenChange={(open) => {
          if (!open) setEditingStandard(null);
        }}
        title="Ubah Standar ISO"
        description="Perbarui kode, nama, versi / tahun, atau keterangan standar ISO."
      >
        <form onSubmit={handleUpdateStandard} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="edit-std-code" label="Kode standar" required>
              <Input
                id="edit-std-code"
                value={editStdCode}
                onChange={(e) => setEditStdCode(e.target.value)}
                disabled={isPending}
                required
              />
            </Field>
            <Field id="edit-std-version" label="Versi / tahun" required>
              <Input
                id="edit-std-version"
                value={editStdVersion}
                onChange={(e) => setEditStdVersion(e.target.value)}
                placeholder="2025"
                disabled={isPending}
                required
              />
            </Field>
          </div>
          <Field id="edit-std-name" label="Nama standar" required>
            <Input
              id="edit-std-name"
              value={editStdName}
              onChange={(e) => setEditStdName(e.target.value)}
              disabled={isPending}
              required
            />
          </Field>
          <Field id="edit-std-desc" label="Keterangan singkat">
            <Input
              id="edit-std-desc"
              value={editStdDesc}
              onChange={(e) => setEditStdDesc(e.target.value)}
              disabled={isPending}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => setEditingStandard(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan perubahan"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editingCategory !== null}
        onOpenChange={(open) => {
          if (!open) setEditingCategory(null);
        }}
        title="Ubah Kategori"
        description="Perbarui kode, nama, atau urutan tampilan kategori."
      >
        <form onSubmit={handleUpdateCategory} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="edit-cat-code" label="Kode kategori" required>
              <Input
                id="edit-cat-code"
                value={editCatCode}
                onChange={(e) => setEditCatCode(e.target.value)}
                disabled={isPending}
                required
              />
            </Field>
            <div className="sm:col-span-2">
              <Field id="edit-cat-name" label="Nama kategori" required>
                <Input
                  id="edit-cat-name"
                  value={editCatName}
                  onChange={(e) => setEditCatName(e.target.value)}
                  disabled={isPending}
                  required
                />
              </Field>
            </div>
          </div>
          <Field id="edit-cat-order" label="Urutan">
            <Input
              id="edit-cat-order"
              type="number"
              min={0}
              value={editCatOrder}
              onChange={(e) => setEditCatOrder(e.target.value)}
              disabled={isPending}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => setEditingCategory(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan perubahan"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editingClause !== null}
        onOpenChange={(open) => {
          if (!open) setEditingClause(null);
        }}
        title="Ubah Klausul"
        description="Perbarui kategori, induk, nomor, judul, atau urutan klausul."
      >
        <form onSubmit={handleUpdateClause} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="edit-clause-cat" label="Kategori" required>
              <Select
                id="edit-clause-cat"
                value={editClauseCategoryId}
                onChange={(e) => setEditClauseCategoryId(e.target.value)}
                disabled={isPending}
                required
              >
                {(activeStandard?.categories ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="edit-clause-parent" label="Induk klausul (opsional)">
              <Select
                id="edit-clause-parent"
                value={editClauseParentId}
                onChange={(e) => setEditClauseParentId(e.target.value)}
                disabled={isPending}
              >
                <option value="">Tanpa induk</option>
                {allClausesInStandard
                  .filter((item) => item.id !== editingClause?.id)
                  .map((cl) => (
                    <option key={cl.id} value={cl.id}>
                      {cl.code} - {cl.title}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field id="edit-clause-code" label="No. klausul" required>
              <Input
                id="edit-clause-code"
                value={editClauseCode}
                onChange={(e) => setEditClauseCode(e.target.value)}
                disabled={isPending}
                required
              />
            </Field>
            <div className="sm:col-span-2">
              <Field id="edit-clause-title" label="Judul klausul" required>
                <Input
                  id="edit-clause-title"
                  value={editClauseTitle}
                  onChange={(e) => setEditClauseTitle(e.target.value)}
                  disabled={isPending}
                  required
                />
              </Field>
            </div>
            <Field id="edit-clause-order" label="Urutan">
              <Input
                id="edit-clause-order"
                type="number"
                min={0}
                value={editClauseOrder}
                onChange={(e) => setEditClauseOrder(e.target.value)}
                disabled={isPending}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => setEditingClause(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan perubahan"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={confirmDelete !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title={confirmDelete?.title ?? "Konfirmasi Hapus"}
      >
        {confirmDelete ? (
          <div className="space-y-4">
            {confirmDelete.blockReason ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3.5 py-3 text-[14px] text-danger"
              >
                {confirmDelete.blockReason}
              </div>
            ) : (
              <p className="text-[14px] text-ink">
                Anda akan menghapus{" "}
                <strong className="text-ink">{confirmDelete.label}</strong> secara
                permanen. Tindakan ini tidak dapat dibatalkan.
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={() => setConfirmDelete(null)}
              >
                {confirmDelete.blockReason ? "Tutup" : "Batal"}
              </Button>
              {!confirmDelete.blockReason ? (
                <Button
                  type="button"
                  variant="danger"
                  disabled={isPending}
                  onClick={handleConfirmDelete}
                >
                  {isPending ? "Menghapus..." : "Ya, hapus"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!isPending && !open) setBulkDeleteOpen(false);
        }}
        title="Hapus Klausul Terpilih"
      >
        <div className="space-y-4">
          <p className="text-[14px] text-ink">
            Anda akan menghapus{" "}
            <strong className="text-ink">
              {visibleSelectedClauseIds.length} klausul
            </strong>{" "}
            secara permanen. Klausul yang masih memiliki sub-klausul yang tidak
            ikut dipilih atau masih dipakai pertanyaan akan dilewati secara
            otomatis.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => setBulkDeleteOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={isPending || visibleSelectedClauseIds.length === 0}
              onClick={handleConfirmBulkDeleteClauses}
            >
              {isPending
                ? "Menghapus..."
                : `Ya, hapus (${visibleSelectedClauseIds.length})`}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
