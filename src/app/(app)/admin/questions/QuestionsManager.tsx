"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { NeutralMark } from "@/components/ui/StatusMark";
import { StateNotice } from "@/components/ui/StateNotice";
import { DownloadIcon, UploadIcon } from "@/components/ui/icons";
import {
  archiveQuestionAction,
  bulkDeleteQuestionsAction,
  bulkUpdateWeightByCategoryAction,
  commitExcelImportAction,
  createQuestionAction,
  deleteQuestionAction,
  duplicateQuestionAction,
  previewExcelImportAction,
  updateQuestionAction,
} from "@/modules/questions/actions";
import {
  detectStandardByFilename,
  getQuestionDeleteBlockReason,
} from "@/modules/questions/filter";
import {
  DEFAULT_OPTION_LABELS,
  DEFAULT_OPTION_SCORES,
  type ExcelImportPreview,
} from "@/modules/questions/constants";

interface StdRef {
  id: string;
  code: string;
  name: string;
}

interface CatRef {
  id: string;
  standardId: string;
  code: string;
  name: string;
}

interface ClauseRef {
  id: string;
  standardId: string;
  categoryId: string;
  code: string;
  title: string;
}

interface OrgUnitRef {
  id: string;
  type: "DIRECTORATE" | "DIVISION" | "DEPARTMENT";
  code: string;
  name: string;
}

interface QuestionRow {
  id: string;
  standardId: string;
  categoryId: string;
  clauseId: string;
  text: string;
  weight: number;
  evidenceGuidance: string | null;
  allowNa: boolean;
  allUnits: boolean;
  sortOrder: number;
  status: "ACTIVE" | "ARCHIVED";
  standard: StdRef;
  category: { id: string; code: string; name: string };
  clause: { id: string; code: string; title: string };
  options: Array<{ id: string; label: string; score: number; sortOrder: number }>;
  targets: Array<{ orgUnit: OrgUnitRef }>;
  _count: { snapshots: number };
}

interface ActiveQuestionFilter {
  standardId?: string;
  categoryId?: string;
  orgUnitId?: string;
  status: "ACTIVE" | "ARCHIVED" | "ALL";
  q?: string;
}

interface OptionDraft {
  label: string;
  score: string;
}

function createDefaultOptions(): OptionDraft[] {
  return DEFAULT_OPTION_LABELS.map((label, idx) => ({
    label,
    score: String(DEFAULT_OPTION_SCORES[idx] ?? (idx + 1) * 20),
  }));
}

export function QuestionsManager({
  questions,
  standards,
  categories,
  clauses,
  orgUnits,
  hasFilter,
  unusedFilteredCount,
  activeFilter,
}: {
  questions: QuestionRow[];
  standards: StdRef[];
  categories: CatRef[];
  clauses: ClauseRef[];
  orgUnits: OrgUnitRef[];
  hasFilter: boolean;
  unusedFilteredCount: number;
  activeFilter: ActiveQuestionFilter;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  // Seleksi & hapus pertanyaan (satuan dan massal)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingQuestion, setDeletingQuestion] = useState<QuestionRow | null>(
    null
  );
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [bulkDeleteMode, setBulkDeleteMode] = useState<
    "SELECTED" | "UNUSED_BY_FILTER" | null
  >(null);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);

  // Dialog tambah/ubah pertanyaan
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [stdId, setStdId] = useState(standards[0]?.id ?? "");
  const [catId, setCatId] = useState("");
  const [clauseId, setClauseId] = useState("");
  const [text, setText] = useState("");
  const [weight, setWeight] = useState("1");
  const [evidenceGuidance, setEvidenceGuidance] = useState("");
  const [allowNa, setAllowNa] = useState(false);
  const [allUnits, setAllUnits] = useState(true);
  const [targetUnitIds, setTargetUnitIds] = useState<string[]>([]);
  const [options, setOptions] = useState<OptionDraft[]>(createDefaultOptions());

  // Dialog bobot massal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkCategoryId, setBulkCategoryId] = useState(categories[0]?.id ?? "");
  const [bulkWeight, setBulkWeight] = useState("1");

  // Dialog impor Excel
  const [importOpen, setImportOpen] = useState(false);
  const [importStandardId, setImportStandardId] = useState(
    activeFilter.standardId ?? ""
  );
  const [importFile, setImportFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ExcelImportPreview | null>(null);

  const selectedImportStandard =
    standards.find((s) => s.id === importStandardId) ?? null;
  const detectedFileStandard = importFile
    ? detectStandardByFilename(importFile.name, standards)
    : null;

  const filteredCats = categories.filter((c) => c.standardId === stdId);
  const filteredClauses = clauses.filter(
    (cl) => cl.standardId === stdId && (!catId || cl.categoryId === catId)
  );

  function openNewQuestion() {
    const firstStd = activeFilter.standardId || (standards[0]?.id ?? "");
    const firstCat = categories.find((c) => c.standardId === firstStd)?.id ?? "";
    const firstClause =
      clauses.find((cl) => cl.categoryId === firstCat)?.id ?? "";
    setEditingId(null);
    setStdId(firstStd);
    setCatId(firstCat);
    setClauseId(firstClause);
    setText("");
    setWeight("1");
    setEvidenceGuidance("");
    setAllowNa(false);
    setAllUnits(true);
    setTargetUnitIds([]);
    setOptions(createDefaultOptions());
    setEditorOpen(true);
  }

  function openEditQuestion(q: QuestionRow) {
    setEditingId(q.id);
    setStdId(q.standardId);
    setCatId(q.categoryId);
    setClauseId(q.clauseId);
    setText(q.text);
    setWeight(String(q.weight));
    setEvidenceGuidance(q.evidenceGuidance ?? "");
    setAllowNa(q.allowNa);
    setAllUnits(q.allUnits);
    setTargetUnitIds(q.targets.map((t) => t.orgUnit.id));
    setOptions(
      q.options.length >= 2
        ? q.options.map((o) => ({ label: o.label, score: String(o.score) }))
        : createDefaultOptions()
    );
    setEditorOpen(true);
  }

  function handleSaveQuestion(e: FormEvent) {
    e.preventDefault();
    setMessage(null);

    const payload = {
      id: editingId ?? undefined,
      standardId: stdId,
      categoryId: catId,
      clauseId,
      text,
      weight: Number(weight) || 1,
      evidenceGuidance: evidenceGuidance || null,
      allowNa,
      allUnits,
      targetOrgUnitIds: allUnits ? [] : targetUnitIds,
      sortOrder: 0,
      status: "ACTIVE" as const,
      options: options.map((opt, idx) => ({
        label: opt.label,
        score: Number(opt.score),
        sortOrder: idx + 1,
      })),
    };

    startTransition(async () => {
      const res = editingId
        ? await updateQuestionAction(payload)
        : await createQuestionAction(payload);

      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        return;
      }

      setMessage({
        tone: "ok",
        text: editingId
          ? "Pertanyaan berhasil diperbarui."
          : "Pertanyaan baru berhasil ditambahkan.",
      });
      setEditorOpen(false);
      router.refresh();
    });
  }

  function openImportDialog() {
    setImportStandardId(activeFilter.standardId ?? "");
    setImportFile(null);
    setPreview(null);
    setImportOpen(true);
  }

  function handlePreviewExcel(e: FormEvent) {
    e.preventDefault();
    if (!importStandardId) {
      setMessage({
        tone: "err",
        text: "Pilih Standar ISO tujuan terlebih dahulu sebelum pratinjau.",
      });
      return;
    }
    if (!importFile) {
      setMessage({ tone: "err", text: "Pilih berkas Excel (.xlsx) terlebih dahulu." });
      return;
    }
    setMessage(null);
    const fd = new FormData();
    fd.append("file", importFile);
    fd.append("standardId", importStandardId);

    startTransition(async () => {
      try {
        const res = await previewExcelImportAction(fd);
        if (!res.ok) {
          setPreview(null);
          setMessage({ tone: "err", text: res.error });
          return;
        }
        setPreview(res.data);
      } catch {
        setPreview(null);
        setMessage({
          tone: "err",
          text: "Gagal memproses pratinjau berkas Excel. Pastikan ukuran berkas tidak melebihi batas unggah server lalu coba lagi.",
        });
      }
    });
  }

  function handleCommitImport() {
    if (!importStandardId) {
      setMessage({
        tone: "err",
        text: "Pilih Standar ISO tujuan terlebih dahulu.",
      });
      return;
    }
    if (!importFile) return;
    setMessage(null);
    const fd = new FormData();
    fd.append("file", importFile);
    fd.append("standardId", importStandardId);
    fd.append("standardId", importStandardId);

    startTransition(async () => {
      try {
        const res = await commitExcelImportAction(fd);
        if (!res.ok) {
          setMessage({ tone: "err", text: res.error });
          return;
        }
        const targetStdLabel = selectedImportStandard?.code ?? "standar tujuan";
        const unknownNote =
          res.data.unknownDepartments.length > 0
            ? ` Kode unit belum terdaftar di Organisasi (${res.data.unknownDepartments.join(", ")}) disimpan tanpa target unit agar tidak terbuka ke unit lain. Daftarkan unit di menu Organisasi lalu sunting target atau impor ulang.`
            : "";
        const clauseNote =
          res.data.updatedClausesCount > 0
            ? `, ${res.data.updatedClausesCount} judul klausul diperbarui`
            : "";
        setMessage({
          tone: "ok",
          text: `Impor ke ${targetStdLabel} selesai: ${res.data.importedCount} pertanyaan baru ditambahkan, ${res.data.updatedCount} pertanyaan diperbarui, ${res.data.skippedDuplicateCount} pertanyaan identik dilewati${clauseNote} (${res.data.skippedIssueCount} baris tidak lengkap dilewati).${unknownNote}`,
        });
        setImportOpen(false);
        setPreview(null);
        setImportFile(null);
        router.refresh();
      } catch {
        setMessage({
          tone: "err",
          text: "Terjadi gangguan saat menyimpan impor ke server. Silakan coba lagi.",
        });
      }
    });
  }

  const deletableVisibleIds = questions
    .filter((q) => q._count.snapshots === 0)
    .map((q) => q.id);
  const visibleSelectedIds = selectedIds.filter((id) =>
    deletableVisibleIds.includes(id)
  );
  const allDeletableSelected =
    deletableVisibleIds.length > 0 &&
    visibleSelectedIds.length === deletableVisibleIds.length;

  function toggleSelectAllVisible(checked: boolean) {
    setSelectedIds(checked ? deletableVisibleIds : []);
  }

  function toggleSelectRow(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleConfirmSingleDelete() {
    if (!deletingQuestion) return;
    setDeleteError(null);
    setMessage(null);

    startTransition(async () => {
      const res = await deleteQuestionAction({ id: deletingQuestion.id });
      if (!res.ok) {
        setDeleteError(res.error ?? "Gagal menghapus pertanyaan.");
        return;
      }
      setSelectedIds((prev) => prev.filter((id) => id !== deletingQuestion.id));
      setMessage({
        tone: "ok",
        text: `Pertanyaan klausul ${deletingQuestion.clause.code} dihapus permanen.`,
      });
      setDeletingQuestion(null);
      router.refresh();
    });
  }

  function handleConfirmBulkDelete() {
    if (!bulkDeleteMode) return;
    setBulkDeleteError(null);
    setMessage(null);

    startTransition(async () => {
      const res =
        bulkDeleteMode === "SELECTED"
          ? await bulkDeleteQuestionsAction({
              mode: "SELECTED",
              ids: visibleSelectedIds,
            })
          : await bulkDeleteQuestionsAction({
              mode: "UNUSED_BY_FILTER",
              ...activeFilter,
            });

      if (!res.ok) {
        setBulkDeleteError(res.error ?? "Gagal menghapus pertanyaan.");
        return;
      }

      const skippedNote =
        res.data.skippedUsedCount > 0
          ? ` (${res.data.skippedUsedCount} pertanyaan yang sudah terpakai di assessment dilewati)`
          : "";
      setSelectedIds([]);
      setMessage({
        tone: "ok",
        text: `${res.data.deletedCount} pertanyaan berhasil dihapus permanen.${skippedNote}`,
      });
      setBulkDeleteMode(null);
      router.refresh();
    });
  }

  const singleDeleteBlockReason = deletingQuestion
    ? getQuestionDeleteBlockReason(deletingQuestion._count.snapshots)
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-ink-soft">
          Perubahan di bank pertanyaan hanya berlaku untuk periode baru. Periode
          yang sudah dibuka membaca salinan snapshot miliknya sendiri.
        </p>
        <div className="flex flex-wrap gap-2">
          {visibleSelectedIds.length > 0 ? (
            <Button
              variant="danger"
              disabled={isPending}
              onClick={() => {
                setBulkDeleteError(null);
                setBulkDeleteMode("SELECTED");
              }}
            >
              Hapus terpilih ({visibleSelectedIds.length})
            </Button>
          ) : null}
          <Button
            variant="danger"
            disabled={isPending || unusedFilteredCount === 0}
            onClick={() => {
              setBulkDeleteError(null);
              setBulkDeleteMode("UNUSED_BY_FILTER");
            }}
          >
            Hapus belum terpakai ({unusedFilteredCount})
          </Button>
          <Button variant="secondary" onClick={() => setBulkOpen(true)}>
            Ubah bobot per kategori
          </Button>
          <Button variant="secondary" onClick={openImportDialog}>
            <UploadIcon size={15} />
            Impor Excel
          </Button>
          <Button variant="primary" onClick={openNewQuestion}>
            Tambah pertanyaan
          </Button>
        </div>
      </div>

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

      {questions.length === 0 ? (
        <StateNotice
          title={
            hasFilter
              ? "Tidak ada pertanyaan yang cocok dengan filter"
              : "Bank pertanyaan masih kosong"
          }
          description={
            hasFilter
              ? "Ubah atau hapus filter di atas untuk menampilkan daftar pertanyaan lain."
              : "Tambahkan pertanyaan secara manual atau unggah berkas Excel MASTER QUESTION menggunakan tombol Impor Excel."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-panel border border-line bg-surface">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                <th className="px-3 py-2.5 w-10">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua pertanyaan yang dapat dihapus di halaman ini"
                    checked={allDeletableSelected}
                    disabled={deletableVisibleIds.length === 0 || isPending}
                    onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                    className="h-4 w-4 accent-accent cursor-pointer disabled:cursor-not-allowed"
                  />
                </th>
                <th className="px-3 py-2.5 w-24">Klausul</th>
                <th className="px-3 py-2.5 w-40">Kategori</th>
                <th className="px-3 py-2.5">Pertanyaan & Opsi Jawaban</th>
                <th className="px-3 py-2.5 w-36">Unit Auditee</th>
                <th className="px-3 py-2.5 w-20">Bobot</th>
                <th className="px-3 py-2.5 w-28">Status</th>
                <th className="px-3 py-2.5 w-48">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {questions.map((q) => {
                const isUsedInSnapshot = q._count.snapshots > 0;
                const isSelected = visibleSelectedIds.includes(q.id);
                return (
                <tr key={q.id} className="hover:bg-paper/50 align-top">
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Pilih pertanyaan klausul ${q.clause.code}`}
                      checked={isSelected}
                      disabled={isUsedInSnapshot || isPending}
                      title={
                        isUsedInSnapshot
                          ? "Sudah dipakai pada snapshot assessment"
                          : "Pilih pertanyaan untuk dihapus"
                      }
                      onChange={() => toggleSelectRow(q.id)}
                      className="h-4 w-4 accent-accent cursor-pointer disabled:cursor-not-allowed"
                    />
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    <span className="font-semibold text-ink">{q.clause.code}</span>
                    <span className="block text-[12px] text-ink-soft">
                      {q.standard.code}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-[13px] text-ink">
                    {q.category.name}
                  </td>
                  <td className="px-3 py-3 space-y-1.5">
                    <p className="font-semibold text-ink">{q.text}</p>
                    {q.evidenceGuidance ? (
                      <p className="text-[12px] text-ink-soft">
                        Panduan evidence: {q.evidenceGuidance}
                      </p>
                    ) : null}
                    <ul className="space-y-0.5 text-[12px] text-ink-soft">
                      {q.options.map((opt) => (
                        <li key={opt.id} className="tabular-nums">
                          <span className="font-semibold text-ink">
                            [{opt.score}]
                          </span>{" "}
                          {opt.label}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-3 py-3 text-[13px] text-ink-soft">
                    {q.allUnits ? (
                      <span>Semua unit auditee</span>
                    ) : q.targets.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {q.targets.map((t) => (
                          <NeutralMark key={t.orgUnit.id}>
                            {t.orgUnit.code}
                          </NeutralMark>
                        ))}
                      </div>
                    ) : (
                      <span className="text-danger font-semibold">
                        Belum ada unit cocok
                      </span>
                    )}
                    {q.allowNa ? (
                      <span className="mt-1 block text-[12px] font-semibold text-ink">
                        Boleh N/A
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 font-semibold tabular-nums">
                    {q.weight}
                  </td>
                  <td className="px-3 py-3">
                    <NeutralMark emphasized={q.status === "ACTIVE"}>
                      {q.status === "ACTIVE" ? "Aktif" : "Arsip"}
                    </NeutralMark>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isPending}
                        onClick={() => openEditQuestion(q)}
                      >
                        Ubah
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const res = await duplicateQuestionAction({ id: q.id });
                            if (!res.ok) {
                              setMessage({ tone: "err", text: res.error });
                              return;
                            }
                            setMessage({
                              tone: "ok",
                              text: "Pertanyaan berhasil disalin.",
                            });
                            router.refresh();
                          })
                        }
                      >
                        Salin
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const nextStatus =
                              q.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE";
                            const res = await archiveQuestionAction({
                              id: q.id,
                              status: nextStatus,
                            });
                            if (!res.ok) {
                              setMessage({ tone: "err", text: res.error });
                              return;
                            }
                            setMessage({
                              tone: "ok",
                              text:
                                nextStatus === "ARCHIVED"
                                  ? "Pertanyaan diarsipkan."
                                  : "Pertanyaan diaktifkan kembali.",
                            });
                            router.refresh();
                          })
                        }
                      >
                        {q.status === "ACTIVE" ? "Arsipkan" : "Aktifkan"}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={isPending}
                        onClick={() => {
                          setDeleteError(null);
                          setDeletingQuestion(q);
                        }}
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

      <Dialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        title={editingId ? "Ubah Pertanyaan" : "Tambah Pertanyaan Baru"}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveQuestion} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="q-std" label="Standar ISO" required>
              <Select
                id="q-std"
                value={stdId}
                onChange={(e) => {
                  const nextStd = e.target.value;
                  setStdId(nextStd);
                  const firstCat =
                    categories.find((c) => c.standardId === nextStd)?.id ?? "";
                  setCatId(firstCat);
                  setClauseId(
                    clauses.find((cl) => cl.categoryId === firstCat)?.id ?? ""
                  );
                }}
                required
              >
                <option value="">Pilih standar</option>
                {standards.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="q-cat" label="Kategori" required>
              <Select
                id="q-cat"
                value={catId}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCatId(nextCat);
                  setClauseId(
                    clauses.find((cl) => cl.categoryId === nextCat)?.id ?? ""
                  );
                }}
                required
              >
                <option value="">Pilih kategori</option>
                {filteredCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="q-clause" label="Klausul" required>
              <Select
                id="q-clause"
                value={clauseId}
                onChange={(e) => setClauseId(e.target.value)}
                required
              >
                <option value="">Pilih klausul</option>
                {filteredClauses.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.code} - {cl.title}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field id="q-text" label="Teks pertanyaan" required>
            <Textarea
              id="q-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              required
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="q-weight" label="Bobot pertanyaan" required>
              <Input
                id="q-weight"
                type="number"
                step="0.1"
                min="0.1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                required
              />
            </Field>
            <div className="sm:col-span-2">
              <Field
                id="q-evidence"
                label="Panduan evidence (opsional)"
                hint="Membantu auditee mengetahui dokumen yang diharapkan."
              >
                <Input
                  id="q-evidence"
                  value={evidenceGuidance}
                  onChange={(e) => setEvidenceGuidance(e.target.value)}
                  placeholder="Contoh: SK Kebijakan SMAP, risalah rapat tinjauan manajemen"
                />
              </Field>
            </div>
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="inline-flex items-center gap-2 text-[14px]">
              <input
                type="checkbox"
                checked={allowNa}
                onChange={(e) => setAllowNa(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              Izinkan pilihan N/A (wajib alasan dan persetujuan auditor)
            </label>
            <label className="inline-flex items-center gap-2 text-[14px]">
              <input
                type="checkbox"
                checked={allUnits}
                onChange={(e) => setAllUnits(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              Berlaku untuk semua unit auditee
            </label>
          </div>

          {!allUnits ? (
            <fieldset className="space-y-2 rounded-control border border-line p-3">
              <legend className="px-1 text-[13px] font-semibold text-ink">
                Unit auditee tujuan (Direktorat / Divisi / Departemen)
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {orgUnits.map((d) => (
                  <label
                    key={d.id}
                    className="inline-flex items-center gap-2 text-[14px]"
                  >
                    <input
                      type="checkbox"
                      checked={targetUnitIds.includes(d.id)}
                      onChange={() =>
                        setTargetUnitIds((prev) =>
                          prev.includes(d.id)
                            ? prev.filter((x) => x !== d.id)
                            : [...prev, d.id]
                        )
                      }
                      className="h-4 w-4 accent-accent"
                    />
                    <span>
                      <strong>{d.code}</strong> - {d.name}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <fieldset className="space-y-2 rounded-control border border-line p-3">
            <div className="flex items-center justify-between">
              <legend className="px-1 text-[13px] font-semibold text-ink">
                Pilihan jawaban dan nilai (nilai disembunyikan dari Auditee)
              </legend>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setOptions((prev) => [...prev, { label: "", score: "100" }])
                }
              >
                Tambah opsi
              </Button>
            </div>
            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <div className="w-24 shrink-0">
                    <Input
                      aria-label={`Nilai opsi ${idx + 1}`}
                      type="number"
                      step="1"
                      min="0"
                      value={opt.score}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, score: e.target.value } : item
                          )
                        )
                      }
                      required
                    />
                  </div>
                  <div className="flex-1">
                    <Input
                      aria-label={`Teks opsi ${idx + 1}`}
                      value={opt.label}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          )
                        )
                      }
                      placeholder={`Deskripsi tingkat ${idx + 1}`}
                      required
                    />
                  </div>
                  {options.length > 2 ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setOptions((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      Hapus
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditorOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan pertanyaan"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        title="Ubah Bobot Massal per Kategori"
        description="Memperbarui bobot seluruh pertanyaan aktif di kategori terpilih."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setMessage(null);
            startTransition(async () => {
              const res = await bulkUpdateWeightByCategoryAction({
                categoryId: bulkCategoryId,
                weight: Number(bulkWeight),
              });
              if (!res.ok) {
                setMessage({ tone: "err", text: res.error });
                return;
              }
              setMessage({
                tone: "ok",
                text: `Bobot diperbarui untuk ${res.data.updatedCount} pertanyaan aktif.`,
              });
              setBulkOpen(false);
              router.refresh();
            });
          }}
          className="space-y-4"
        >
          <Field id="bulk-cat" label="Kategori" required>
            <Select
              id="bulk-cat"
              value={bulkCategoryId}
              onChange={(e) => setBulkCategoryId(e.target.value)}
              required
            >
              <option value="">Pilih kategori</option>
              {standards.map((std) => {
                const stdCategories = categories.filter(
                  (c) => c.standardId === std.id
                );
                if (stdCategories.length === 0) return null;
                return (
                  <optgroup key={std.id} label={std.code}>
                    {stdCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} - {c.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </Select>
          </Field>
          <Field id="bulk-w" label="Bobot baru" required>
            <Input
              id="bulk-w"
              type="number"
              step="0.1"
              min="0.1"
              value={bulkWeight}
              onChange={(e) => setBulkWeight(e.target.value)}
              required
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setBulkOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              Terapkan bobot
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open);
          if (!open) {
            setPreview(null);
          }
        }}
        title="Impor Bank Pertanyaan dari Excel (.xlsx)"
        description="Pratinjau membaca lembar MASTER QUESTION (atau lembar pertama) dan menghitung baris dengan kolom Question terisi. Baris yang tidak lengkap akan ditandai jelas."
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-paper/70 px-3.5 py-2.5">
            <div className="space-y-0.5 text-[13px]">
              <p className="font-semibold text-ink">
                Template Excel Impor Pertanyaan
              </p>
              <p className="text-ink-soft">
                {selectedImportStandard
                  ? `Menyesuaikan struktur database dengan daftar unit auditee, kategori, dan klausul aktif ${selectedImportStandard.code}.`
                  : "Menyesuaikan struktur database dengan daftar unit auditee, kategori, dan klausul aktif."}
              </p>
            </div>
            <a
              href={
                importStandardId
                  ? `/api/questions/template?standardId=${encodeURIComponent(importStandardId)}`
                  : "/api/questions/template"
              }
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-button border border-line bg-surface px-4 py-1.5 text-[13px] font-semibold text-accent hover:border-line-strong hover:bg-paper"
            >
              <DownloadIcon size={14} />
              Unduh template (.xlsx)
            </a>
          </div>

          <form onSubmit={handlePreviewExcel} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="imp-std" label="Standar ISO tujuan" required>
                <Select
                  id="imp-std"
                  value={importStandardId}
                  onChange={(e) => {
                    setImportStandardId(e.target.value);
                    setPreview(null);
                  }}
                  required
                >
                  <option value="">-- Pilih Standar ISO tujuan --</option>
                  {standards.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="imp-file" label="Berkas Excel (.xlsx)" required>
                <input
                  id="imp-file"
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setImportFile(file);
                    setPreview(null);
                    if (file && !importStandardId) {
                      const detected = detectStandardByFilename(
                        file.name,
                        standards
                      );
                      if (detected) {
                        setImportStandardId(detected.id);
                      }
                    }
                  }}
                  className="block w-full text-[14px] text-ink file:mr-3 file:rounded-button file:border file:border-line file:bg-paper file:px-3.5 file:py-1.5 file:text-[13px] file:font-semibold"
                />
              </Field>
            </div>
            {detectedFileStandard &&
            selectedImportStandard &&
            detectedFileStandard.id !== selectedImportStandard.id ? (
              <div
                role="alert"
                className="rounded-control border border-status-ofi-fg/40 bg-status-ofi-bg px-3 py-2 text-[13px] text-status-ofi-fg"
              >
                Perhatian: nama berkas mengacu ke{" "}
                <strong>{detectedFileStandard.code}</strong>, sedangkan Standar
                ISO tujuan yang dipilih adalah{" "}
                <strong>{selectedImportStandard.code}</strong>. Pastikan pilihan
                standar tujuan sudah sesuai.
              </div>
            ) : null}
            <Button
              type="submit"
              variant="secondary"
              disabled={isPending || !importFile || !importStandardId}
            >
              {isPending ? "Memeriksa berkas..." : "Pratinjau berkas"}
            </Button>
          </form>

          {preview ? (
            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex flex-wrap gap-4 text-[14px] tabular-nums">
                <span>
                  Lembar: <strong>{preview.sheetName}</strong>
                </span>
                <span>
                  Total baris pertanyaan: <strong>{preview.totalQuestionRows}</strong>
                </span>
                <span className="text-success-text">
                  Valid: <strong>{preview.validRows.length}</strong>
                </span>
                <span className={preview.issues.length > 0 ? "text-danger" : ""}>
                  Tidak lengkap: <strong>{preview.issues.length}</strong>
                </span>
              </div>

              {preview.importSummary ? (
                <div className="rounded-control border border-line bg-paper p-3 space-y-1 text-[13px] tabular-nums">
                  <p className="font-semibold text-ink">
                    Ringkasan sinkronisasi ke{" "}
                    {selectedImportStandard?.code ?? "standar tujuan"}:
                  </p>
                  <p className="text-ink-soft">
                    Bank Pertanyaan:{" "}
                    <strong className="text-ink">
                      {preview.importSummary.newQuestionsCount} baru
                    </strong>
                    ,{" "}
                    <strong className="text-ink">
                      {preview.importSummary.updatedQuestionsCount} diperbarui
                    </strong>
                    ,{" "}
                    <strong className="text-ink">
                      {preview.importSummary.skippedDuplicateCount} sama (dilewati)
                    </strong>
                  </p>
                  <p className="text-ink-soft">
                    Standar &amp; Klausul:{" "}
                    <strong className="text-ink">
                      {preview.importSummary.newCategoriesCount} kategori baru
                    </strong>
                    ,{" "}
                    <strong className="text-ink">
                      {preview.importSummary.newClausesCount} klausul baru
                    </strong>
                    ,{" "}
                    <strong className="text-ink">
                      {preview.importSummary.updatedClausesCount} judul klausul
                      diperbarui
                    </strong>
                  </p>
                </div>
              ) : null}

              {(() => {
                const registeredCodes = new Set(
                  orgUnits.map((u) => u.code.toUpperCase())
                );
                const fileUnitCodes = Array.from(
                  new Set(
                    preview.validRows.flatMap((r) =>
                      r.departmentCodes.map((c) => c.toUpperCase())
                    )
                  )
                ).sort();
                const matchedCodes = fileUnitCodes.filter((c) =>
                  registeredCodes.has(c)
                );
                const missingCodes = fileUnitCodes.filter(
                  (c) => !registeredCodes.has(c)
                );

                if (fileUnitCodes.length === 0) return null;

                return (
                  <div className="rounded-control border border-line bg-paper p-3 space-y-1 text-[13px]">
                    <p className="text-ink">
                      <strong>Unit cocok di Organisasi:</strong>{" "}
                      {matchedCodes.length > 0 ? matchedCodes.join(", ") : "-"}
                    </p>
                    {missingCodes.length > 0 ? (
                      <p className="text-danger">
                        <strong>Unit belum terdaftar sebagai Auditee:</strong>{" "}
                        {missingCodes.join(", ")}. Soal untuk kode tersebut tidak
                        akan dibagikan ke unit lain. Tambahkan kode tersebut di
                        menu Organisasi sebelum mengimpor agar langsung tertaut.
                      </p>
                    ) : null}
                  </div>
                );
              })()}

              {preview.issues.length > 0 ? (
                <div className="rounded-control border border-danger/40 bg-status-major-bg/30 p-3 space-y-2">
                  <p className="text-[13px] font-semibold text-danger">
                    Baris tidak lengkap (tidak akan diimpor sampai diperbaiki di
                    berkas):
                  </p>
                  <ul className="max-h-44 overflow-y-auto space-y-1 text-[13px] text-ink">
                    {preview.issues.map((issue) => (
                      <li
                        key={`${issue.sheetName ?? "sheet"}-${issue.rowNumber}`}
                        className="tabular-nums"
                      >
                        <strong>
                          {issue.sheetName ? `[${issue.sheetName}] ` : ""}
                          Baris {issue.rowNumber}:
                        </strong>{" "}
                        {issue.reasons.join(" ")} ({issue.questionPreview})
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setImportOpen(false)}>
                  Batal
                </Button>
                <Button
                  variant="primary"
                  disabled={
                    isPending ||
                    !importStandardId ||
                    preview.validRows.length === 0
                  }
                  onClick={handleCommitImport}
                >
                  {isPending
                    ? "Mengimpor..."
                    : preview.importSummary
                      ? `Terapkan impor (${preview.importSummary.newQuestionsCount} baru, ${preview.importSummary.updatedQuestionsCount} diperbarui)`
                      : `Impor ${preview.validRows.length} pertanyaan ke ${selectedImportStandard?.code ?? "standar tujuan"}`}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deletingQuestion)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingQuestion(null);
            setDeleteError(null);
          }
        }}
        title="Hapus Pertanyaan"
        description="Penghapusan hanya diizinkan untuk pertanyaan yang belum dipakai pada snapshot periode/assessment."
        maxWidthClass="max-w-md"
      >
        {deletingQuestion ? (
          <div className="space-y-4">
            <p className="text-[14px] text-ink">
              Anda akan menghapus permanen pertanyaan klausul{" "}
              <strong>{deletingQuestion.clause.code}</strong>:
            </p>
            <p className="rounded-control border border-line bg-paper p-3 text-[13px] text-ink">
              {deletingQuestion.text}
            </p>

            {singleDeleteBlockReason ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {singleDeleteBlockReason}
              </div>
            ) : null}

            {deleteError && deleteError !== singleDeleteBlockReason ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {deleteError}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setDeletingQuestion(null)}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                disabled={isPending || Boolean(singleDeleteBlockReason)}
                onClick={handleConfirmSingleDelete}
              >
                {isPending ? "Menghapus..." : "Hapus permanen"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(bulkDeleteMode)}
        onOpenChange={(open) => {
          if (!open) {
            setBulkDeleteMode(null);
            setBulkDeleteError(null);
          }
        }}
        title={
          bulkDeleteMode === "SELECTED"
            ? `Hapus ${visibleSelectedIds.length} Pertanyaan Terpilih`
            : `Hapus ${unusedFilteredCount} Pertanyaan Belum Terpakai`
        }
        description="Penghapusan massal bersifat permanen dan hanya berlaku untuk pertanyaan yang belum dipakai pada snapshot periode/assessment."
        maxWidthClass="max-w-md"
      >
        {bulkDeleteMode ? (
          <div className="space-y-4">
            <p className="text-[14px] text-ink">
              {bulkDeleteMode === "SELECTED" ? (
                <>
                  Anda akan menghapus permanen{" "}
                  <strong>{visibleSelectedIds.length} pertanyaan</strong> yang
                  dipilih pada halaman ini.
                </>
              ) : (
                <>
                  Anda akan menghapus permanen{" "}
                  <strong>{unusedFilteredCount} pertanyaan</strong> yang cocok
                  dengan filter aktif saat ini dan belum pernah dipakai pada
                  periode/assessment.
                </>
              )}{" "}
              Tindakan ini tidak dapat dikembalikan.
            </p>

            {bulkDeleteError ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {bulkDeleteError}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setBulkDeleteMode(null)}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                disabled={isPending}
                onClick={handleConfirmBulkDelete}
              >
                {isPending ? "Menghapus..." : "Hapus permanen"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
