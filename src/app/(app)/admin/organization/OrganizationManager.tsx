"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { ORG_UNIT_TYPE_LABELS, type OrgUnitTypeKey } from "@/lib/labels";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select } from "@/components/ui/Field";
import { NeutralMark } from "@/components/ui/StatusMark";
import { StateNotice } from "@/components/ui/StateNotice";
import {
  createOrgUnitAction,
  deleteOrgUnitAction,
  toggleOrgUnitActiveAction,
  updateOrgUnitAction,
} from "@/modules/organization/actions";
import {
  getOrgUnitDeleteBlockReason,
  type OrgUnitHierarchyRow,
} from "@/modules/organization/hierarchy";

type TypeFilter = "ALL" | OrgUnitTypeKey;

export function OrganizationManager({
  units,
}: {
  units: OrgUnitHierarchyRow[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<OrgUnitHierarchyRow | null>(
    null
  );
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [unitType, setUnitType] = useState<OrgUnitTypeKey>("DEPARTMENT");
  const [parentId, setParentId] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [unitName, setUnitName] = useState("");
  const [isAuditable, setIsAuditable] = useState(true);

  const [deletingUnit, setDeletingUnit] = useState<OrgUnitHierarchyRow | null>(
    null
  );
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const directorates = useMemo(
    () =>
      units.filter(
        (u) => u.type === "DIRECTORATE" && u.id !== editingUnit?.id
      ),
    [units, editingUnit?.id]
  );

  const departmentParents = useMemo(
    () =>
      units.filter(
        (u) =>
          (u.type === "DIRECTORATE" || u.type === "DIVISION") &&
          u.id !== editingUnit?.id
      ),
    [units, editingUnit?.id]
  );

  const counts = useMemo(() => {
    let dir = 0;
    let div = 0;
    let dept = 0;
    for (const row of units) {
      if (row.type === "DIRECTORATE") dir += 1;
      else if (row.type === "DIVISION") div += 1;
      else dept += 1;
    }
    return {
      ALL: units.length,
      DIRECTORATE: dir,
      DIVISION: div,
      DEPARTMENT: dept,
    };
  }, [units]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const showHierarchyIndent = typeFilter === "ALL" && normalizedQuery.length === 0;

  const filteredRows = useMemo(() => {
    return units.filter((row) => {
      if (typeFilter !== "ALL" && row.type !== typeFilter) return false;
      if (!normalizedQuery) return true;
      return (
        row.code.toLowerCase().includes(normalizedQuery) ||
        row.name.toLowerCase().includes(normalizedQuery) ||
        (row.parentCode?.toLowerCase().includes(normalizedQuery) ?? false)
      );
    });
  }, [units, typeFilter, normalizedQuery]);

  function openCreateDialog(
    initialType: OrgUnitTypeKey,
    initialParentId?: string
  ) {
    setEditingUnit(null);
    setDialogError(null);
    setUnitType(initialType);
    if (initialType === "DIRECTORATE") {
      setParentId("");
      setIsAuditable(false);
    } else if (initialType === "DIVISION") {
      setParentId(initialParentId ?? "");
      setIsAuditable(false);
    } else {
      setParentId(initialParentId ?? "");
      setIsAuditable(true);
    }
    setUnitCode("");
    setUnitName("");
    setDialogOpen(true);
  }

  function openEditDialog(row: OrgUnitHierarchyRow) {
    setEditingUnit(row);
    setDialogError(null);
    setUnitType(row.type);
    setParentId(row.parentId ?? "");
    setUnitCode(row.code);
    setUnitName(row.name);
    setIsAuditable(row.isAuditable);
    setDialogOpen(true);
  }

  function openDeleteDialog(row: OrgUnitHierarchyRow) {
    setDeleteError(null);
    setDeletingUnit(row);
  }

  function handleUnitTypeChange(nextType: OrgUnitTypeKey) {
    setUnitType(nextType);
    setDialogError(null);
    setParentId("");
    if (!editingUnit) {
      setIsAuditable(nextType === "DEPARTMENT");
    }
  }

  function runInlineAction(
    fn: () => Promise<{ ok: boolean; error?: string }>,
    successText: string
  ) {
    setMessage(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        setMessage({
          tone: "err",
          text: res.error ?? "Gagal memperbarui data organisasi.",
        });
        return;
      }
      setMessage({ tone: "ok", text: successText });
      router.refresh();
    });
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setDialogError(null);
    setMessage(null);

    const resolvedParentId =
      unitType === "DIRECTORATE" ? null : parentId || null;

    startTransition(async () => {
      const res = editingUnit
        ? await updateOrgUnitAction({
            id: editingUnit.id,
            type: unitType,
            parentId: resolvedParentId,
            code: unitCode,
            name: unitName,
            isAuditable,
          })
        : await createOrgUnitAction({
            type: unitType,
            parentId: resolvedParentId,
            code: unitCode,
            name: unitName,
            isAuditable,
          });

      if (!res.ok) {
        setDialogError(res.error ?? "Gagal menyimpan unit organisasi.");
        return;
      }

      const label = ORG_UNIT_TYPE_LABELS[unitType];
      const upperCode = unitCode.trim().toUpperCase();
      setMessage({
        tone: "ok",
        text: editingUnit
          ? `${label} ${upperCode} diperbarui.`
          : `${label} ${upperCode} ditambahkan.`,
      });
      setDialogOpen(false);
      setEditingUnit(null);
      router.refresh();
    });
  }

  function handleConfirmDelete() {
    if (!deletingUnit) return;
    setDeleteError(null);
    setMessage(null);

    startTransition(async () => {
      const res = await deleteOrgUnitAction({ id: deletingUnit.id });
      if (!res.ok) {
        setDeleteError(res.error ?? "Gagal menghapus unit organisasi.");
        return;
      }
      setMessage({
        tone: "ok",
        text: `${ORG_UNIT_TYPE_LABELS[deletingUnit.type]} ${deletingUnit.code} dihapus.`,
      });
      setDeletingUnit(null);
      router.refresh();
    });
  }

  const filterOptions: Array<{ key: TypeFilter; label: string }> = [
    { key: "ALL", label: "Semua" },
    { key: "DIRECTORATE", label: "Direktorat" },
    { key: "DIVISION", label: "Divisi" },
    { key: "DEPARTMENT", label: "Departemen" },
  ];

  const deleteBlockReason = deletingUnit
    ? getOrgUnitDeleteBlockReason({
        children: deletingUnit.childrenCount,
        assessments: deletingUnit.assessmentsCount,
        auditees: deletingUnit.auditeesCount,
        questionTargets: deletingUnit.questionTargetsCount,
      })
    : null;

  return (
    <div className="space-y-4">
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter tingkat unit organisasi"
            className="inline-flex flex-wrap rounded-control border border-line-strong bg-surface p-0.5"
          >
            {filterOptions.map((opt) => {
              const active = typeFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTypeFilter(opt.key)}
                  className={`min-h-[34px] rounded-control px-3 py-1 text-[13px] font-semibold transition-colors duration-100 cursor-pointer tabular-nums ${
                    active
                      ? "bg-accent text-white"
                      : "text-ink-soft hover:bg-paper hover:text-ink"
                  }`}
                >
                  {opt.label} ({counts[opt.key]})
                </button>
              );
            })}
          </div>

          <div className="w-full sm:w-64">
            <label htmlFor="org-search" className="sr-only">
              Cari kode atau nama unit
            </label>
            <Input
              id="org-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode atau nama unit..."
            />
          </div>
        </div>

        <Button
          variant="primary"
          onClick={() =>
            openCreateDialog(
              units.length === 0 ? "DIRECTORATE" : "DEPARTMENT"
            )
          }
        >
          Tambah unit
        </Button>
      </div>

      {units.length === 0 ? (
        <StateNotice
          title="Struktur organisasi masih kosong"
          description="Tekan Tambah unit untuk menambahkan Direktorat, Divisi, atau Departemen (induk bersifat opsional). Setiap tingkat unit dapat ditandai sebagai unit Auditee."
        />
      ) : filteredRows.length === 0 ? (
        <div className="rounded-panel border border-line bg-surface p-6 text-center">
          <p className="text-[14px] text-ink-soft">
            Tidak ada unit organisasi yang sesuai dengan filter atau kata kunci
            pencarian.
          </p>
          <div className="mt-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setTypeFilter("ALL");
                setSearchQuery("");
              }}
            >
              Reset filter
            </Button>
          </div>
        </div>
      ) : (
        <div className="w-full overflow-x-auto rounded-panel border border-line bg-surface">
          <table className="w-full border-collapse text-left text-[14px]">
            <caption className="sr-only">
              Tabel struktur organisasi Direktorat, Divisi, dan Departemen
            </caption>
            <thead>
              <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Kode
                </th>
                <th scope="col" className="px-3 py-2.5 min-w-[220px]">
                  Unit Organisasi
                </th>
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Tingkat
                </th>
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Induk
                </th>
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Unit Auditee
                </th>
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Status
                </th>
                <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredRows.map((row) => {
                const indentClass =
                  showHierarchyIndent && row.depth === 1
                    ? "pl-5"
                    : showHierarchyIndent && row.depth >= 2
                      ? "pl-10"
                      : "";

                return (
                  <tr
                    key={row.id}
                    className={`align-middle transition-colors duration-100 hover:bg-paper/60 ${
                      row.type === "DIRECTORATE" ? "bg-paper/40" : ""
                    }`}
                  >
                    <td className="px-3 py-2.5 font-semibold text-ink tabular-nums whitespace-nowrap">
                      {row.code}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className={`flex items-center gap-2 ${indentClass}`}>
                        {showHierarchyIndent && row.depth > 0 ? (
                          <span
                            aria-hidden="true"
                            className="inline-block h-3 w-3 shrink-0 border-b border-l border-line-strong"
                          />
                        ) : null}
                        <span
                          className={
                            row.type === "DIRECTORATE" || row.type === "DIVISION"
                              ? "font-semibold text-ink"
                              : "text-ink"
                          }
                        >
                          {row.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink-soft">
                      {ORG_UNIT_TYPE_LABELS[row.type]}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {row.parentCode ? (
                        <span
                          className="text-ink tabular-nums"
                          title={row.parentName ?? undefined}
                        >
                          {row.parentCode}
                        </span>
                      ) : (
                        <span className="text-ink-soft">-</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {row.isAuditable ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <NeutralMark emphasized>Auditee</NeutralMark>
                          <span className="text-[12px] text-ink-soft tabular-nums">
                            {row.auditeesCount} akun, {row.assessmentsCount} audit
                          </span>
                        </div>
                      ) : (
                        <span className="text-[13px] text-ink-soft">
                          Bukan auditee
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <NeutralMark emphasized={row.isActive}>
                        {row.isActive ? "Aktif" : "Nonaktif"}
                      </NeutralMark>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isPending}
                          onClick={() => openEditDialog(row)}
                        >
                          Ubah
                        </Button>

                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isPending}
                          onClick={() =>
                            runInlineAction(
                              () =>
                                toggleOrgUnitActiveAction({
                                  id: row.id,
                                  value: !row.isActive,
                                }),
                              `Status ${ORG_UNIT_TYPE_LABELS[row.type].toLowerCase()} ${row.code} diperbarui.`
                            )
                          }
                        >
                          {row.isActive ? "Nonaktifkan" : "Aktifkan"}
                        </Button>

                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isPending}
                          onClick={() => openDeleteDialog(row)}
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
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setDialogError(null);
            setEditingUnit(null);
          }
        }}
        title={
          editingUnit
            ? `Ubah Unit: ${editingUnit.code}`
            : "Tambah Unit Organisasi"
        }
        description={
          editingUnit
            ? "Perbarui tingkat, induk, kode, nama, atau status unit Auditee."
            : "Pilih tingkat unit (Direktorat, Divisi, atau Departemen) lalu isi kode dan namanya. Induk bersifat opsional."
        }
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
          {dialogError ? (
            <div
              role="alert"
              className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
            >
              {dialogError}
            </div>
          ) : null}

          <Field id="unit-type" label="Tingkat unit" required>
            <Select
              id="unit-type"
              value={unitType}
              onChange={(e) =>
                handleUnitTypeChange(e.target.value as OrgUnitTypeKey)
              }
            >
              <option value="DIRECTORATE">Direktorat</option>
              <option value="DIVISION">Divisi</option>
              <option value="DEPARTMENT">Departemen</option>
            </Select>
          </Field>

          {unitType === "DIVISION" ? (
            <Field id="unit-parent-dir" label="Direktorat induk (opsional)">
              <Select
                id="unit-parent-dir"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">Tanpa induk (Divisi mandiri)</option>
                {directorates.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} - {d.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          {unitType === "DEPARTMENT" ? (
            <Field id="unit-parent-div" label="Unit induk (opsional)">
              <Select
                id="unit-parent-div"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">Tanpa induk (Departemen mandiri)</option>
                {departmentParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.parentCode
                      ? `${p.parentCode} / ${p.code} - ${p.name}`
                      : `${p.code} - ${p.name}`}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          <Field
            id="unit-code"
            label="Kode unit"
            hint={
              unitType === "DEPARTMENT"
                ? "Contoh: FKAP, BPS, LRE, PLO, FAR"
                : unitType === "DIVISION"
                  ? "Contoh: HCM, DIV-CORP, DIV-OPS"
                  : "Contoh: TOP, DIR-OPS, CSD"
            }
            required
          >
            <Input
              id="unit-code"
              value={unitCode}
              onChange={(e) => setUnitCode(e.target.value)}
              placeholder={
                unitType === "DEPARTMENT"
                  ? "FKAP"
                  : unitType === "DIVISION"
                    ? "HCM"
                    : "TOP"
              }
              required
            />
          </Field>

          <Field id="unit-name" label="Nama unit" required>
            <Input
              id="unit-name"
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
              placeholder={
                unitType === "DEPARTMENT"
                  ? "Fungsi Kepatuhan Anti Penyuapan"
                  : unitType === "DIVISION"
                    ? "Human Capital Management"
                    : "Top Management"
              }
              required
            />
          </Field>

          <label className="inline-flex items-center gap-2 text-[14px] text-ink">
            <input
              type="checkbox"
              checked={isAuditable}
              onChange={(e) => setIsAuditable(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            Jadikan unit ini sebagai unit Auditee
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => setDialogOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending
                ? "Menyimpan..."
                : editingUnit
                  ? "Simpan perubahan"
                  : "Simpan unit"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deletingUnit)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingUnit(null);
            setDeleteError(null);
          }
        }}
        title={
          deletingUnit
            ? `Hapus Unit: ${deletingUnit.code}`
            : "Hapus Unit Organisasi"
        }
        description="Penghapusan hanya diizinkan untuk unit yang belum memiliki sub-unit, akun auditee, target pertanyaan, maupun riwayat assessment."
        maxWidthClass="max-w-md"
      >
        {deletingUnit ? (
          <div className="space-y-4">
            <p className="text-[14px] text-ink">
              Anda akan menghapus{" "}
              <strong>
                {ORG_UNIT_TYPE_LABELS[deletingUnit.type]} {deletingUnit.code} (
                {deletingUnit.name})
              </strong>
              . Tindakan ini permanen dan tidak dapat dikembalikan.
            </p>

            {deleteBlockReason ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {deleteBlockReason}
              </div>
            ) : null}

            {deleteError && deleteError !== deleteBlockReason ? (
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
                onClick={() => setDeletingUnit(null)}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                disabled={isPending || Boolean(deleteBlockReason)}
                onClick={handleConfirmDelete}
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
