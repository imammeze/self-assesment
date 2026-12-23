"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import {
  ASSESSMENT_STATUS_LABELS,
  ORG_UNIT_TYPE_LABELS,
  PERIOD_STATUS_LABELS,
  type AssessmentStatusKey,
  type PeriodStatusKey,
} from "@/lib/labels";
import { formatDateInput, formatDateWib } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select } from "@/components/ui/Field";
import { NeutralMark } from "@/components/ui/StatusMark";
import { StateNotice } from "@/components/ui/StateNotice";
import {
  assignAssessmentMetaAction,
  closePeriodAction,
  createPeriodAction,
  deleteAssessmentAction,
  deletePeriodAction,
  openPeriodAction,
  reopenPeriodAction,
  supplementPeriodSnapshotAction,
  updatePeriodAction,
} from "@/modules/periods/actions";
import {
  getAssessmentDeleteWarning,
  getPeriodDeleteWarning,
} from "@/modules/periods/delete-guard";
import { getDefaultReopenEndDate } from "@/modules/periods/lifecycle";

interface StdRef {
  id: string;
  code: string;
  name: string;
  version?: string;
}

interface AuditorCandidate {
  id: string;
  name: string;
  email: string;
  blockedOrgUnitIds: string[];
  competencies: Array<{ standardId: string }>;
}

interface AssessmentRow {
  id: string;
  standardId: string;
  orgUnitId: string;
  status: AssessmentStatusKey;
  leadAuditeeName: string | null;
  auditDate: Date | string | null;
  auditTimeSlot: string | null;
  location: string | null;
  room: string | null;
  standard: { id: string; code: string; name: string };
  orgUnit: {
    id: string;
    type: "DIRECTORATE" | "DIVISION" | "DEPARTMENT";
    code: string;
    name: string;
    parent: {
      code: string;
      name: string;
      parent: { code: string; name: string } | null;
    } | null;
  };
  auditors: Array<{
    slot: "PRIMARY" | "SECONDARY";
    user: { id: string; name: string; email: string };
  }>;
  _count: { questions: number };
  usage: {
    answersCount: number;
    evidencesCount: number;
    findingsCount: number;
  };
}

interface PeriodRow {
  id: string;
  name: string;
  year: number;
  startDate: Date | string;
  endDate: Date | string;
  status: PeriodStatusKey;
  autoCloseOnEndDate: boolean;
  standards: Array<{ standard: StdRef }>;
  assessments: AssessmentRow[];
}

export function PeriodsManager({
  periods,
  standards,
  auditors,
}: {
  periods: PeriodRow[];
  standards: StdRef[];
  auditors: AuditorCandidate[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [autoCloseOnEndDate, setAutoCloseOnEndDate] = useState(false);
  const [selectedStdIds, setSelectedStdIds] = useState<string[]>(
    standards[0] ? [standards[0].id] : []
  );

  const [editingPeriod, setEditingPeriod] = useState<PeriodRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editYear, setEditYear] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editAutoClose, setEditAutoClose] = useState(false);
  const [editPeriodError, setEditPeriodError] = useState<string | null>(null);

  const [reopeningPeriod, setReopeningPeriod] = useState<PeriodRow | null>(
    null
  );
  const [reopenEndDate, setReopenEndDate] = useState("");
  const [reopenError, setReopenError] = useState<string | null>(null);

  const [editingAsm, setEditingAsm] = useState<AssessmentRow | null>(null);
  const [primaryAuditorId, setPrimaryAuditorId] = useState("");
  const [secondaryAuditorId, setSecondaryAuditorId] = useState("");
  const [leadAuditeeName, setLeadAuditeeName] = useState("");
  const [auditDate, setAuditDate] = useState("");
  const [auditTimeSlot, setAuditTimeSlot] = useState("");
  const [location, setLocation] = useState("");
  const [room, setRoom] = useState("");

  const [deletingPeriod, setDeletingPeriod] = useState<PeriodRow | null>(null);
  const [deletePeriodError, setDeletePeriodError] = useState<string | null>(
    null
  );
  const [deletingAssessment, setDeletingAssessment] =
    useState<AssessmentRow | null>(null);
  const [deleteAssessmentError, setDeleteAssessmentError] = useState<
    string | null
  >(null);
  const [supplementingPeriod, setSupplementingPeriod] =
    useState<PeriodRow | null>(null);
  const [supplementError, setSupplementError] = useState<string | null>(null);

  function openAssignDialog(asm: AssessmentRow) {
    setEditingAsm(asm);
    setPrimaryAuditorId(
      asm.auditors.find((a) => a.slot === "PRIMARY")?.user.id ?? ""
    );
    setSecondaryAuditorId(
      asm.auditors.find((a) => a.slot === "SECONDARY")?.user.id ?? ""
    );
    setLeadAuditeeName(asm.leadAuditeeName ?? "");
    setAuditDate(formatDateInput(asm.auditDate));
    setAuditTimeSlot(asm.auditTimeSlot ?? "");
    setLocation(asm.location ?? "");
    setRoom(asm.room ?? "");
  }

  function openEditPeriodDialog(period: PeriodRow) {
    setEditingPeriod(period);
    setEditName(period.name);
    setEditYear(String(period.year));
    setEditStartDate(formatDateInput(period.startDate));
    setEditEndDate(formatDateInput(period.endDate));
    setEditAutoClose(period.autoCloseOnEndDate);
    setEditPeriodError(null);
  }

  function openReopenPeriodDialog(period: PeriodRow) {
    setReopeningPeriod(period);
    setReopenEndDate(
      getDefaultReopenEndDate(period.endDate, period.autoCloseOnEndDate)
    );
    setReopenError(null);
  }

  function handleCreatePeriod(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const res = await createPeriodAction({
        name,
        year: Number(year),
        startDate,
        endDate,
        autoCloseOnEndDate,
        standardIds: selectedStdIds,
      });
      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        return;
      }
      setMessage({
        tone: "ok",
        text: `Periode '${name}' dibuat dengan status Draf. Klik 'Buka & Snapshot' saat bank pertanyaan siap.`,
      });
      setCreateOpen(false);
      setName("");
      setAutoCloseOnEndDate(false);
      router.refresh();
    });
  }

  function handleUpdatePeriod(e: FormEvent) {
    e.preventDefault();
    if (!editingPeriod) return;
    setEditPeriodError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await updatePeriodAction({
        periodId: editingPeriod.id,
        name: editName,
        year: Number(editYear),
        startDate: editStartDate,
        endDate: editEndDate,
        autoCloseOnEndDate: editAutoClose,
      });
      if (!res.ok) {
        setEditPeriodError(res.error);
        return;
      }
      setMessage({
        tone: "ok",
        text: `Pengaturan periode '${editName}' diperbarui.`,
      });
      setEditingPeriod(null);
      router.refresh();
    });
  }

  function handleConfirmReopenPeriod(e: FormEvent) {
    e.preventDefault();
    if (!reopeningPeriod) return;
    setReopenError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await reopenPeriodAction({
        periodId: reopeningPeriod.id,
        endDate: reopenEndDate,
      });
      if (!res.ok) {
        setReopenError(res.error);
        return;
      }
      setMessage({
        tone: "ok",
        text: `Periode '${reopeningPeriod.name}' dibuka kembali hingga ${formatDateWib(`${reopenEndDate}T00:00:00.000Z`)}.`,
      });
      setReopeningPeriod(null);
      router.refresh();
    });
  }

  function handleOpenPeriod(p: PeriodRow) {
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await openPeriodAction({ periodId: p.id });
        if (!res.ok) {
          setMessage({ tone: "err", text: res.error });
          return;
        }
        setMessage({
          tone: "ok",
          text: `Periode '${p.name}' dibuka. Tersalin snapshot ${res.data.assessmentsCreated} assessment dan ${res.data.questionsSnapshotted} butir pertanyaan.`,
        });
        router.refresh();
      } catch {
        setMessage({
          tone: "err",
          text: "Terjadi gangguan saat membuka periode dan menyalin snapshot. Silakan coba lagi.",
        });
      }
    });
  }

  function handleConfirmSupplementSnapshot() {
    if (!supplementingPeriod) return;
    const targetPeriod = supplementingPeriod;
    setSupplementError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await supplementPeriodSnapshotAction({
          periodId: targetPeriod.id,
        });
        if (!res.ok) {
          setSupplementError(res.error);
          return;
        }
        setSupplementingPeriod(null);
        if (res.data.assessmentsCreated === 0) {
          setMessage({
            tone: "ok",
            text: `Semua standar ISO dan unit auditee yang memenuhi syarat pada periode '${targetPeriod.name}' sudah memiliki lembar assessment (0 snapshot baru ditambahkan).`,
          });
          return;
        }
        setMessage({
          tone: "ok",
          text: `Snapshot susulan periode '${targetPeriod.name}' selesai. Ditambahkan ${res.data.assessmentsCreated} assessment baru (${res.data.questionsSnapshotted} butir pertanyaan) tanpa mengubah assessment yang sudah berjalan.`,
        });
        router.refresh();
      } catch {
        setSupplementError(
          "Terjadi gangguan saat menjalankan snapshot susulan. Silakan coba lagi."
        );
      }
    });
  }

  function handleClosePeriod(p: PeriodRow) {
    setMessage(null);
    startTransition(async () => {
      const res = await closePeriodAction({ periodId: p.id });
      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        return;
      }
      setMessage({
        tone: "ok",
        text: `Periode '${p.name}' ditutup. Pengisian dan perubahan nilai kini terkunci.`,
      });
      router.refresh();
    });
  }

  function handleSaveAssignment(e: FormEvent) {
    e.preventDefault();
    if (!editingAsm) return;
    setMessage(null);
    startTransition(async () => {
      const res = await assignAssessmentMetaAction({
        assessmentId: editingAsm.id,
        primaryAuditorId: primaryAuditorId || null,
        secondaryAuditorId: secondaryAuditorId || null,
        leadAuditeeName: leadAuditeeName || null,
        auditDate: auditDate || null,
        auditTimeSlot: auditTimeSlot || null,
        location: location || null,
        room: room || null,
      });
      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        return;
      }
      setMessage({
        tone: "ok",
        text: `Penugasan auditor dan jadwal untuk ${editingAsm.standard.code} - ${editingAsm.orgUnit.code} disimpan.`,
      });
      setEditingAsm(null);
      router.refresh();
    });
  }

  const eligibleAuditorsForEditing = editingAsm
    ? auditors.filter(
        (aud) =>
          aud.competencies.some((c) => c.standardId === editingAsm.standardId) &&
          !aud.blockedOrgUnitIds.includes(editingAsm.orgUnitId)
      )
    : [];

  function handleConfirmDeletePeriod() {
    if (!deletingPeriod) return;
    setDeletePeriodError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await deletePeriodAction({ periodId: deletingPeriod.id });
      if (!res.ok) {
        setDeletePeriodError(res.error ?? "Gagal menghapus periode.");
        return;
      }
      setMessage({
        tone: "ok",
        text: `Periode '${deletingPeriod.name}' dihapus permanen.`,
      });
      setDeletingPeriod(null);
      router.refresh();
    });
  }

  function handleConfirmDeleteAssessment() {
    if (!deletingAssessment) return;
    setDeleteAssessmentError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await deleteAssessmentAction({
        assessmentId: deletingAssessment.id,
      });
      if (!res.ok) {
        setDeleteAssessmentError(res.error ?? "Gagal menghapus assessment.");
        return;
      }
      setMessage({
        tone: "ok",
        text: `Assessment ${deletingAssessment.standard.code} - ${deletingAssessment.orgUnit.code} dihapus permanen.`,
      });
      setDeletingAssessment(null);
      router.refresh();
    });
  }

  const periodDeleteWarning = deletingPeriod
    ? getPeriodDeleteWarning({
        status: deletingPeriod.status,
        assessments: deletingPeriod.assessments.map((a) => ({
          status: a.status,
          ...a.usage,
        })),
      })
    : null;

  const assessmentDeleteWarning = deletingAssessment
    ? getAssessmentDeleteWarning({
        status: deletingAssessment.status,
        ...deletingAssessment.usage,
      })
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-ink-soft">
          Saat periode dibuka, sistem menyalin bank pertanyaan aktif sebagai
          snapshot permanen periode tersebut.
        </p>
        <Button variant="primary" onClick={() => setCreateOpen(true)}>
          Buat periode baru
        </Button>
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

      {periods.length === 0 ? (
        <StateNotice
          title="Belum ada periode penilaian"
          description="Buat periode baru, pilih standar ISO yang ikut serta, lalu buka periode untuk membuat lembar kerja assessment bagi setiap departemen."
        />
      ) : (
        <div className="space-y-6">
          {periods.map((period) => (
            <section
              key={period.id}
              className="rounded-panel border border-line bg-surface"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper px-4 py-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-[19px] font-semibold text-ink">
                      {period.name}
                    </h2>
                    <NeutralMark emphasized={period.status === "OPEN"}>
                      {PERIOD_STATUS_LABELS[period.status]}
                    </NeutralMark>
                    {period.autoCloseOnEndDate ? (
                      <NeutralMark>Tutup otomatis</NeutralMark>
                    ) : null}
                  </div>
                  <p className="text-[13px] text-ink-soft tabular-nums">
                    Tahun {period.year} | {formatDateWib(period.startDate)} s.d.{" "}
                    {formatDateWib(period.endDate)} | Standar:{" "}
                    {period.standards.map((s) => s.standard.code).join(", ")} |{" "}
                    {period.autoCloseOnEndDate
                      ? "Tutup otomatis setelah tanggal selesai"
                      : "Tutup manual oleh Admin"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {period.status === "DRAFT" ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isPending}
                      onClick={() => handleOpenPeriod(period)}
                    >
                      Buka & Snapshot Pertanyaan
                    </Button>
                  ) : null}
                  {period.status === "OPEN" ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isPending}
                        onClick={() => {
                          setSupplementError(null);
                          setSupplementingPeriod(period);
                        }}
                      >
                        Snapshot Susulan
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleClosePeriod(period)}
                      >
                        Tutup periode
                      </Button>
                    </>
                  ) : null}
                  {period.status === "CLOSED" ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isPending}
                      onClick={() => openReopenPeriodDialog(period)}
                    >
                      Buka kembali periode
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isPending}
                    onClick={() => openEditPeriodDialog(period)}
                  >
                    Ubah
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={isPending}
                    onClick={() => {
                      setDeletePeriodError(null);
                      setDeletingPeriod(period);
                    }}
                  >
                    Hapus periode
                  </Button>
                </div>
              </div>

              {period.assessments.length === 0 ? (
                <p className="px-4 py-4 text-[14px] text-ink-soft">
                  Periode masih berstatus Draf. Buka periode untuk membentuk
                  assessment departemen dan menugaskan auditor.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[14px]">
                    <thead>
                      <tr className="border-b border-line text-[12px] text-ink-soft">
                        <th className="px-3 py-2">Unit Auditee</th>
                        <th className="px-3 py-2">Standar</th>
                        <th className="px-3 py-2">Butir</th>
                        <th className="px-3 py-2">Auditor Penugasan</th>
                        <th className="px-3 py-2">Jadwal & Lokasi</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {period.assessments.map((asm) => (
                        <tr key={asm.id} className="hover:bg-paper/50">
                          <td className="px-3 py-2.5">
                            <span className="font-semibold text-ink tabular-nums">
                              {asm.orgUnit.code}
                            </span>{" "}
                            <span className="text-ink">{asm.orgUnit.name}</span>
                            <span className="block text-[12px] text-ink-soft">
                              {ORG_UNIT_TYPE_LABELS[asm.orgUnit.type]}
                              {asm.orgUnit.parent
                                ? ` | ${[asm.orgUnit.parent.parent?.code, asm.orgUnit.parent.code].filter(Boolean).join(" / ")}`
                                : ""}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                            {asm.standard.code}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums">
                            {asm._count.questions}
                          </td>
                          <td className="px-3 py-2.5 text-[13px]">
                            {asm.auditors.length > 0 ? (
                              asm.auditors.map((a) => (
                                <div key={a.user.id}>
                                  <span className="font-semibold text-ink">
                                    {a.slot === "PRIMARY" ? "Auditor 1:" : "Auditor 2:"}
                                  </span>{" "}
                                  {a.user.name}
                                </div>
                              ))
                            ) : (
                              <span className="text-danger">Belum ditugaskan</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-[13px] text-ink-soft tabular-nums">
                            <div>
                              {asm.auditDate ? formatDateWib(asm.auditDate) : "Belum dijadwalkan"}
                              {asm.auditTimeSlot ? ` (${asm.auditTimeSlot})` : ""}
                            </div>
                            {asm.location || asm.room ? (
                              <div>
                                {[asm.location, asm.room].filter(Boolean).join(" / ")}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5">
                            <NeutralMark emphasized={asm.status === "COMPLETED"}>
                              {ASSESSMENT_STATUS_LABELS[asm.status]}
                            </NeutralMark>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={isPending}
                                onClick={() => openAssignDialog(asm)}
                              >
                                Atur auditor & jadwal
                              </Button>
                              <Link
                                href={`/assessments/${asm.id}`}
                                className="inline-flex min-h-[34px] items-center rounded-button border border-line bg-surface px-4 py-1 text-[13px] font-semibold text-accent hover:bg-paper hover:border-line-strong"
                              >
                                Buka lembar
                              </Link>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={isPending}
                                onClick={() => {
                                  setDeleteAssessmentError(null);
                                  setDeletingAssessment(asm);
                                }}
                              >
                                Hapus
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Buat Periode Self Assessment"
      >
        <form onSubmit={handleCreatePeriod} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field id="p-name" label="Nama periode" required>
                <Input
                  id="p-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Self Assessment Semester 1 2026"
                  required
                />
              </Field>
            </div>
            <Field id="p-year" label="Tahun" required>
              <Input
                id="p-year"
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                required
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="p-start" label="Tanggal mulai" required>
              <Input
                id="p-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </Field>
            <Field id="p-end" label="Tanggal selesai" required>
              <Input
                id="p-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </Field>
          </div>

          <label
            htmlFor="p-autoclose"
            className="flex items-start gap-2.5 rounded-control border border-line bg-paper/60 px-3 py-2.5 text-[14px] text-ink cursor-pointer"
          >
            <input
              id="p-autoclose"
              type="checkbox"
              checked={autoCloseOnEndDate}
              onChange={(e) => setAutoCloseOnEndDate(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span>
              <span className="font-semibold">
                Tutup periode otomatis setelah tanggal selesai
              </span>
              <span className="block text-[12px] text-ink-soft">
                Bila dicentang, periode akan otomatis ditutup mulai pukul 00.00 WIB
                pada hari setelah tanggal selesai dan tetap bisa dibuka kembali oleh Admin.
              </span>
            </span>
          </label>

          <fieldset className="space-y-2 rounded-control border border-line p-3">
            <legend className="px-1 text-[13px] font-semibold text-ink">
              Standar ISO dalam periode ini
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {standards.map((std) => (
                <label
                  key={std.id}
                  className="inline-flex items-center gap-2 text-[14px]"
                >
                  <input
                    type="checkbox"
                    checked={selectedStdIds.includes(std.id)}
                    onChange={() =>
                      setSelectedStdIds((prev) =>
                        prev.includes(std.id)
                          ? prev.filter((x) => x !== std.id)
                          : [...prev, std.id]
                      )
                    }
                    className="h-4 w-4 accent-accent"
                  />
                  <span>
                    <strong>{std.code}</strong> - {std.name}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan periode"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(editingAsm)}
        onOpenChange={(open) => {
          if (!open) setEditingAsm(null);
        }}
        title="Penugasan Auditor & Jadwal Audit"
        description={
          editingAsm
            ? `${editingAsm.standard.code} untuk ${editingAsm.orgUnit.type === "DIVISION" ? "Divisi" : "Departemen"} ${editingAsm.orgUnit.code} (${editingAsm.orgUnit.name}). Daftar auditor otomatis menyaring kompetensi standar dan mengecualikan auditee unit ini maupun unit induknya.`
            : undefined
        }
      >
        <form onSubmit={handleSaveAssignment} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="asg-aud1" label="Auditor 1 (Utama)">
              <Select
                id="asg-aud1"
                value={primaryAuditorId}
                onChange={(e) => setPrimaryAuditorId(e.target.value)}
              >
                <option value="">Belum ditetapkan</option>
                {eligibleAuditorsForEditing.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.email})
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="asg-aud2" label="Auditor 2 (Pendamping, opsional)">
              <Select
                id="asg-aud2"
                value={secondaryAuditorId}
                onChange={(e) => setSecondaryAuditorId(e.target.value)}
              >
                <option value="">Tidak ada</option>
                {eligibleAuditorsForEditing.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.email})
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field id="asg-lead" label="Nama penanggung jawab Auditee (opsional)">
            <Input
              id="asg-lead"
              value={leadAuditeeName}
              onChange={(e) => setLeadAuditeeName(e.target.value)}
              placeholder="Kepala Departemen / PIC"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="asg-date" label="Tanggal audit">
              <Input
                id="asg-date"
                type="date"
                value={auditDate}
                onChange={(e) => setAuditDate(e.target.value)}
              />
            </Field>
            <Field id="asg-slot" label="Sesi / jam">
              <Input
                id="asg-slot"
                value={auditTimeSlot}
                onChange={(e) => setAuditTimeSlot(e.target.value)}
                placeholder="09.00 - 11.30 WIB"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="asg-loc" label="Lokasi">
              <Input
                id="asg-loc"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Kantor Pusat / Daring"
              />
            </Field>
            <Field id="asg-room" label="Ruang">
              <Input
                id="asg-room"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="Ruang Rapat Lantai 3"
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingAsm(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan penugasan"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deletingPeriod)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingPeriod(null);
            setDeletePeriodError(null);
          }
        }}
        title={
          deletingPeriod
            ? `Hapus Periode: ${deletingPeriod.name}`
            : "Hapus Periode"
        }
        description="Periode beserta seluruh sesi assessment, jawaban, evidence, dan temuan di dalamnya akan dihapus permanen."
        maxWidthClass="max-w-md"
      >
        {deletingPeriod ? (
          <div className="space-y-4">
            <p className="text-[14px] text-ink">
              Anda akan menghapus periode <strong>{deletingPeriod.name}</strong>{" "}
              (status {PERIOD_STATUS_LABELS[deletingPeriod.status]},{" "}
              {deletingPeriod.assessments.length} assessment). Tindakan ini
              permanen dan tidak dapat dikembalikan.
            </p>

            {periodDeleteWarning ? (
              <div
                role="status"
                className="rounded-control border border-status-ofi-fg/40 bg-status-ofi-bg/70 px-3 py-2 text-[13px] text-status-ofi-fg"
              >
                {periodDeleteWarning}
              </div>
            ) : null}

            {deletePeriodError ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {deletePeriodError}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setDeletingPeriod(null)}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                disabled={isPending}
                onClick={handleConfirmDeletePeriod}
              >
                {isPending ? "Menghapus..." : "Hapus permanen"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(deletingAssessment)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingAssessment(null);
            setDeleteAssessmentError(null);
          }
        }}
        title={
          deletingAssessment
            ? `Hapus Assessment: ${deletingAssessment.standard.code} - ${deletingAssessment.orgUnit.code}`
            : "Hapus Assessment"
        }
        description="Sesi assessment beserta seluruh snapshot pertanyaan, jawaban, evidence, dan temuan di dalamnya akan dihapus permanen."
        maxWidthClass="max-w-md"
      >
        {deletingAssessment ? (
          <div className="space-y-4">
            <p className="text-[14px] text-ink">
              Anda akan menghapus penugasan assessment{" "}
              <strong>
                {deletingAssessment.standard.code} -{" "}
                {deletingAssessment.orgUnit.code} (
                {deletingAssessment.orgUnit.name})
              </strong>{" "}
              beserta {deletingAssessment._count.questions} butir snapshot
              pertanyaannya.
            </p>

            {assessmentDeleteWarning ? (
              <div
                role="status"
                className="rounded-control border border-status-ofi-fg/40 bg-status-ofi-bg/70 px-3 py-2 text-[13px] text-status-ofi-fg"
              >
                {assessmentDeleteWarning}
              </div>
            ) : null}

            {deleteAssessmentError ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {deleteAssessmentError}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setDeletingAssessment(null)}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                disabled={isPending}
                onClick={handleConfirmDeleteAssessment}
              >
                {isPending ? "Menghapus..." : "Hapus permanen"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(editingPeriod)}
        onOpenChange={(open) => {
          if (!open) {
            setEditingPeriod(null);
            setEditPeriodError(null);
          }
        }}
        title={
          editingPeriod ? `Ubah Periode: ${editingPeriod.name}` : "Ubah Periode"
        }
        description="Perbarui nama, jadwal tanggal, atau pengaturan penutupan otomatis untuk periode ini."
      >
        {editingPeriod ? (
          <form onSubmit={handleUpdatePeriod} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Field id="ep-name" label="Nama periode" required>
                  <Input
                    id="ep-name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </Field>
              </div>
              <Field id="ep-year" label="Tahun" required>
                <Input
                  id="ep-year"
                  type="number"
                  value={editYear}
                  onChange={(e) => setEditYear(e.target.value)}
                  required
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="ep-start" label="Tanggal mulai" required>
                <Input
                  id="ep-start"
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  required
                />
              </Field>
              <Field id="ep-end" label="Tanggal selesai" required>
                <Input
                  id="ep-end"
                  type="date"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                  required
                />
              </Field>
            </div>

            <label
              htmlFor="ep-autoclose"
              className="flex items-start gap-2.5 rounded-control border border-line bg-paper/60 px-3 py-2.5 text-[14px] text-ink cursor-pointer"
            >
              <input
                id="ep-autoclose"
                type="checkbox"
                checked={editAutoClose}
                onChange={(e) => setEditAutoClose(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-accent"
              />
              <span>
                <span className="font-semibold">
                  Tutup periode otomatis setelah tanggal selesai
                </span>
                <span className="block text-[12px] text-ink-soft">
                  Jika aktif, periode berstatus Dibuka otomatis menjadi Ditutup
                  mulai pukul 00.00 WIB pada hari setelah tanggal selesai.
                </span>
              </span>
            </label>

            {editPeriodError ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {editPeriodError}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setEditingPeriod(null)}
              >
                Batal
              </Button>
              <Button type="submit" variant="primary" disabled={isPending}>
                {isPending ? "Menyimpan..." : "Simpan perubahan"}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(reopeningPeriod)}
        onOpenChange={(open) => {
          if (!open) {
            setReopeningPeriod(null);
            setReopenError(null);
          }
        }}
        title={
          reopeningPeriod
            ? `Buka Kembali Periode: ${reopeningPeriod.name}`
            : "Buka Kembali Periode"
        }
        description="Membuka kembali periode mempertahankan seluruh snapshot pertanyaan, jawaban, evidence, dan temuan yang sudah ada."
        maxWidthClass="max-w-md"
      >
        {reopeningPeriod ? (
          <form onSubmit={handleConfirmReopenPeriod} className="space-y-4">
            <p className="text-[14px] text-ink">
              Periode <strong>{reopeningPeriod.name}</strong> sebelumnya dijadwalkan
              berakhir pada{" "}
              <strong className="tabular-nums">
                {formatDateWib(reopeningPeriod.endDate)}
              </strong>
              .
            </p>

            <Field
              id="reopen-end"
              label="Tanggal selesai baru"
              hint={
                reopeningPeriod.autoCloseOnEndDate
                  ? "Tutup otomatis aktif: periode akan tetap terbuka hingga pukul 23.59 WIB pada tanggal ini lalu otomatis tertutup keesokan harinya."
                  : "Tutup otomatis nonaktif: periode tetap terbuka hingga Admin menutupnya secara manual."
              }
              required
            >
              <Input
                id="reopen-end"
                type="date"
                value={reopenEndDate}
                onChange={(e) => setReopenEndDate(e.target.value)}
                required
              />
            </Field>

            {reopenError ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {reopenError}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setReopeningPeriod(null)}
              >
                Batal
              </Button>
              <Button type="submit" variant="primary" disabled={isPending}>
                {isPending ? "Membuka..." : "Buka kembali periode"}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(supplementingPeriod)}
        onOpenChange={(open) => {
          if (!open) {
            setSupplementingPeriod(null);
            setSupplementError(null);
          }
        }}
        title={
          supplementingPeriod
            ? `Snapshot Susulan: ${supplementingPeriod.name}`
            : "Snapshot Susulan"
        }
        description="Membuatkan lembar assessment khusus bagi pasangan standar ISO dan unit auditee yang belum memiliki assessment di periode ini."
        maxWidthClass="max-w-md"
      >
        {supplementingPeriod ? (
          <div className="space-y-4">
            <p className="text-[14px] text-ink">
              Sistem akan memeriksa bank pertanyaan aktif untuk standar{" "}
              <strong>
                {supplementingPeriod.standards
                  .map((s) => s.standard.code)
                  .join(", ")}
              </strong>{" "}
              dan membuatkan lembar assessment baru hanya bagi standar/unit yang
              belum terdaftar di periode ini.
            </p>
            <p className="rounded-control border border-line bg-paper px-3 py-2 text-[13px] text-ink-soft">
              Seluruh assessment yang sudah berjalan beserta jawaban, evidence,
              penugasan auditor, dan temuannya tidak akan diubah.
            </p>

            {supplementError ? (
              <div
                role="alert"
                className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[13px] text-danger"
              >
                {supplementError}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setSupplementingPeriod(null)}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                disabled={isPending}
                onClick={handleConfirmSupplementSnapshot}
              >
                {isPending ? "Menyalin..." : "Jalankan snapshot susulan"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
