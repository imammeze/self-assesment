"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { NeutralMark } from "@/components/ui/StatusMark";
import {
  createCategoryAction,
  createClauseAction,
  createStandardAction,
  updateCategoryAction,
  updateClauseAction,
  updateStandardAction,
} from "@/modules/standards/actions";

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
  _count: { questions: number };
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
  _count: { questions: number; assessments: number };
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

  // Form tambah standar
  const [stdCode, setStdCode] = useState("");
  const [stdName, setStdName] = useState("");
  const [stdVersion, setStdVersion] = useState("");
  const [stdDesc, setStdDesc] = useState("");

  // Form tambah kategori
  const [catCode, setCatCode] = useState("");
  const [catName, setCatName] = useState("");
  const [catOrder, setCatOrder] = useState("1");

  // Form tambah klausul
  const [clauseCategoryId, setClauseCategoryId] = useState("");
  const [clauseParentId, setClauseParentId] = useState("");
  const [clauseCode, setClauseCode] = useState("");
  const [clauseTitle, setClauseTitle] = useState("");
  const [clauseOrder, setClauseOrder] = useState("1");

  const activeStandard =
    standards.find((s) => s.id === selectedStandardId) ?? standards[0] ?? null;

  const allClausesInStandard = activeStandard
    ? activeStandard.categories.flatMap((c) => c.clauses)
    : [];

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

      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {standards.map((std) => {
          const selected = activeStandard?.id === std.id;
          return (
            <button
              key={std.id}
              type="button"
              onClick={() => {
                setSelectedStandardId(std.id);
                setClauseCategoryId(std.categories[0]?.id ?? "");
              }}
              className={`rounded-control border px-3 py-1.5 text-[14px] font-semibold transition-colors duration-100 ${
                selected
                  ? "border-accent bg-accent text-white"
                  : "border-line-strong bg-surface text-ink hover:bg-paper"
              }`}
            >
              {std.code} ({std.version})
            </button>
          );
        })}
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
              {activeStandard.categories.map((cat) => (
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
                    >
                      {cat.status === "ACTIVE" ? "Arsipkan" : "Aktifkan kembali"}
                    </Button>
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
                            <th className="px-4 py-2 w-28">Klausul</th>
                            <th className="px-4 py-2">Judul</th>
                            <th className="px-4 py-2 w-24">Induk</th>
                            <th className="px-4 py-2 w-28">Pertanyaan</th>
                            <th className="px-4 py-2 w-32">Status</th>
                            <th className="px-4 py-2 w-32">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {cat.clauses.map((cl) => (
                            <tr key={cl.id}>
                              <td className="px-4 py-2 font-semibold tabular-nums">
                                {cl.code}
                              </td>
                              <td className="px-4 py-2">{cl.title}</td>
                              <td className="px-4 py-2 tabular-nums text-ink-soft">
                                {cl.parent?.code ?? "-"}
                              </td>
                              <td className="px-4 py-2 tabular-nums">
                                {cl._count.questions}
                              </td>
                              <td className="px-4 py-2">
                                <NeutralMark emphasized={cl.status === "ACTIVE"}>
                                  {cl.status === "ACTIVE" ? "Aktif" : "Diarsipkan"}
                                </NeutralMark>
                              </td>
                              <td className="px-4 py-2">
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
                                >
                                  {cl.status === "ACTIVE" ? "Arsipkan" : "Aktifkan"}
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      <form
        onSubmit={handleCreateStandard}
        className="rounded-panel border border-line bg-surface p-4 space-y-3"
      >
        <p className="text-[14px] font-semibold text-ink">
          Tambah Standar ISO Baru
        </p>
        <div className="grid gap-3 md:grid-cols-4">
          <Field id="std-code" label="Kode standar" required>
            <Input
              id="std-code"
              value={stdCode}
              onChange={(e) => setStdCode(e.target.value)}
              placeholder="ISO-22301"
              required
            />
          </Field>
          <Field id="std-name" label="Nama standar" required>
            <Input
              id="std-name"
              value={stdName}
              onChange={(e) => setStdName(e.target.value)}
              placeholder="Business Continuity Management"
              required
            />
          </Field>
          <Field id="std-version" label="Versi / tahun" required>
            <Input
              id="std-version"
              value={stdVersion}
              onChange={(e) => setStdVersion(e.target.value)}
              placeholder="2019"
              required
            />
          </Field>
          <Field id="std-desc" label="Keterangan singkat">
            <Input
              id="std-desc"
              value={stdDesc}
              onChange={(e) => setStdDesc(e.target.value)}
              placeholder="Opsional"
            />
          </Field>
        </div>
        <Button type="submit" variant="secondary" size="sm" disabled={isPending}>
          Tambah standar
        </Button>
      </form>
    </div>
  );
}
