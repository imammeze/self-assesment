"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import {
  FINDING_FOLLOW_UP_LABELS,
  type FindingFollowUpStatusKey,
  type FindingStatusKey,
} from "@/lib/labels";
import { formatBytes, formatDateTimeWib, formatDateWib } from "@/lib/format";
import {
  updateFindingMitigationAction,
  verifyFindingAction,
} from "@/modules/findings/actions";
import {
  addFindingLinkEvidenceAction,
  checkEvidenceHashAction,
  finalizePresignedEvidenceAction,
  requestEvidenceUploadUrlAction,
  uploadFindingEvidenceAction,
} from "@/modules/evidence/actions";
import { uploadEvidenceWithDedup } from "@/modules/evidence/client-compress";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { FindingStatusMark, NeutralMark } from "@/components/ui/StatusMark";
import { StateNotice } from "@/components/ui/StateNotice";
import { AlertIcon, FileIcon, LinkIcon } from "@/components/ui/icons";

export interface FindingRowView {
  id: string;
  assessmentId: string;
  periodName: string;
  standardCode: string;
  departmentCode: string;
  departmentName: string;
  clauseCode: string;
  questionText: string;
  statusCode: FindingStatusKey;
  statusLabel: string;
  point: number;
  description: string | null;
  ncaDate: string | null;
  dueDate: string | null;
  reAuditDate: string | null;
  mitigationPlan: string | null;
  picName: string | null;
  followUpStatus: FindingFollowUpStatusKey;
  isOverdue: boolean;
  canUpdateMitigation: boolean;
  canVerify: boolean;
  evidences: Array<{
    id: string;
    type: "FILE" | "LINK";
    originalName: string | null;
    sizeBytes: number | null;
    url: string | null;
    description: string | null;
  }>;
  progressLogs: Array<{
    id: string;
    note: string;
    createdAt: string;
  }>;
}

export function FindingsWorkspace({
  findings,
  hasFilter,
  maxEvidenceFileSizeMb,
}: {
  findings: FindingRowView[];
  hasFilter: boolean;
  maxEvidenceFileSizeMb: number;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const selected = findings.find((f) => f.id === selectedId) ?? null;

  // Auditee mitigation state
  const [mitigationPlan, setMitigationPlan] = useState("");
  const [picName, setPicName] = useState("");
  const [progressNote, setProgressNote] = useState("");
  const [fileToUpload, setFileToUpload] = useState<File | null>(null);
  const [fileDesc, setFileDesc] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkDesc, setLinkDesc] = useState("");

  // Auditor verification state
  const [verificationNote, setVerificationNote] = useState("");

  function openFinding(item: FindingRowView) {
    setSelectedId(item.id);
    setMitigationPlan(item.mitigationPlan ?? "");
    setPicName(item.picName ?? "");
    setProgressNote("");
    setVerificationNote("");
    setFileToUpload(null);
    setFileDesc("");
    setLinkUrl("");
    setLinkDesc("");
    setFeedback(null);
  }

  function handleSaveMitigation(submitForVerification: boolean) {
    if (!selected) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await updateFindingMitigationAction({
        findingId: selected.id,
        mitigationPlan,
        picName,
        progressNote: progressNote || undefined,
        submitForVerification,
      });
      if (!res.ok) {
        setFeedback({ tone: "err", text: res.error });
        return;
      }
      setProgressNote("");
      setFeedback({
        tone: "ok",
        text: submitForVerification
          ? "Tindak lanjut diajukan ke Auditor untuk verifikasi."
          : "Rencana mitigasi dan progres berhasil disimpan.",
      });
      router.refresh();
    });
  }

  function handleUploadFixFile(e: FormEvent) {
    e.preventDefault();
    if (!selected || !fileToUpload) return;
    const findingId = selected.id;
    const selectedFile = fileToUpload;
    setFeedback(null);

    startTransition(async () => {
      const res = await uploadEvidenceWithDedup({
        file: selectedFile,
        extraFields: {
          findingId,
          description: fileDesc,
        },
        checkHash: checkEvidenceHashAction,
        upload: uploadFindingEvidenceAction,
        presigned: {
          targetType: "finding",
          targetId: findingId,
          requestUploadUrl: requestEvidenceUploadUrlAction,
          finalizeUpload: finalizePresignedEvidenceAction,
        },
      });
      if (!res.ok) {
        setFeedback({ tone: "err", text: res.error });
        return;
      }
      setFileToUpload(null);
      setFileDesc("");
      setFeedback({
        tone: "ok",
        text: `Bukti perbaikan '${res.data.originalName}' berhasil diunggah.`,
      });
      router.refresh();
    });
  }

  function handleAddFixLink(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await addFindingLinkEvidenceAction({
        findingId: selected.id,
        url: linkUrl,
        description: linkDesc,
      });
      if (!res.ok) {
        setFeedback({ tone: "err", text: res.error });
        return;
      }
      setLinkUrl("");
      setLinkDesc("");
      setFeedback({ tone: "ok", text: "Tautan bukti perbaikan ditambahkan." });
      router.refresh();
    });
  }

  function handleVerify(decision: "CLOSE" | "REOPEN") {
    if (!selected) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await verifyFindingAction({
        findingId: selected.id,
        decision,
        verificationNote: verificationNote || undefined,
      });
      if (!res.ok) {
        setFeedback({ tone: "err", text: res.error });
        return;
      }
      setFeedback({
        tone: "ok",
        text:
          decision === "CLOSE"
            ? "Temuan telah diverifikasi dan ditutup."
            : "Temuan dikembalikan ke Auditee untuk perbaikan lanjutan.",
      });
      setVerificationNote("");
      router.refresh();
    });
  }

  if (findings.length === 0) {
    return (
      <StateNotice
        title={hasFilter ? "Tidak ada temuan yang cocok" : "Belum ada temuan audit"}
        description={
          hasFilter
            ? "Ubah filter di atas untuk menampilkan daftar temuan lainnya."
            : "Temuan akan muncul di sini setelah Auditor menetapkan status temuan pada lembar tinjauan."
        }
      />
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-panel border border-line bg-surface">
        <table className="w-full border-collapse text-left text-[14px]">
          <thead>
            <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
              <th className="px-3 py-2.5">Klausul & Departemen</th>
              <th className="px-3 py-2.5">Status Temuan</th>
              <th className="px-3 py-2.5">Deskripsi & Mitigasi</th>
              <th className="px-3 py-2.5 whitespace-nowrap">NCA / Tenggat</th>
              <th className="px-3 py-2.5">Tindak Lanjut</th>
              <th className="px-3 py-2.5">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {findings.map((f) => (
              <tr key={f.id} className="hover:bg-paper/60 align-top">
                <td className="px-3 py-2.5">
                  <span className="font-semibold text-ink tabular-nums">
                    {f.clauseCode}
                  </span>{" "}
                  <span className="font-semibold text-accent">
                    {f.departmentCode}
                  </span>
                  <span className="block text-[12px] text-ink-soft">
                    {f.standardCode} | {f.periodName}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <FindingStatusMark
                    code={f.statusCode}
                    label={f.statusLabel}
                    point={f.point}
                  />
                </td>
                <td className="px-3 py-2.5 max-w-md space-y-1">
                  <p className="text-ink">
                    {f.description || f.questionText}
                  </p>
                  {f.mitigationPlan ? (
                    <p className="text-[12px] text-ink-soft">
                      <strong>Mitigasi ({f.picName ?? "-"}):</strong>{" "}
                      {f.mitigationPlan}
                    </p>
                  ) : null}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-[13px]">
                  <div className="text-ink-soft">
                    NCA: {formatDateWib(f.ncaDate)}
                  </div>
                  <div className={f.isOverdue ? "font-semibold text-danger" : "text-ink"}>
                    Tenggat: {formatDateWib(f.dueDate)}
                  </div>
                  {f.reAuditDate ? (
                    <div className="text-[12px] text-ink-soft">
                      Re-audit: {formatDateWib(f.reAuditDate)}
                    </div>
                  ) : null}
                  {f.isOverdue ? (
                    <span className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-danger">
                      <AlertIcon size={13} />
                      Lewat tenggat
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2.5">
                  <NeutralMark emphasized={f.followUpStatus === "CLOSED"}>
                    {FINDING_FOLLOW_UP_LABELS[f.followUpStatus]}
                  </NeutralMark>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openFinding(f)}
                    >
                      Tindak lanjut
                    </Button>
                    <Link
                      href={`/assessments/${f.assessmentId}`}
                      className="inline-flex min-h-[34px] items-center rounded-button border border-line bg-surface px-4 py-1 text-[12px] font-semibold text-accent hover:bg-paper hover:border-line-strong"
                    >
                      Lembar
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
        title={
          selected
            ? `Tindak Lanjut Temuan ${selected.departmentCode} - Klausul ${selected.clauseCode}`
            : "Detail Temuan"
        }
        maxWidthClass="max-w-3xl"
      >
        {selected ? (
          <div className="space-y-4">
            {feedback ? (
              <div
                role={feedback.tone === "err" ? "alert" : "status"}
                className={`rounded-control border px-3 py-2 text-[14px] ${
                  feedback.tone === "err"
                    ? "border-danger bg-status-major-bg/50 text-danger"
                    : "border-success-text/40 bg-status-compliance-bg text-success-text"
                }`}
              >
                {feedback.text}
              </div>
            ) : null}

            <div className="rounded-control border border-line bg-paper p-3.5 space-y-2 text-[14px]">
              <div className="flex flex-wrap items-center gap-2">
                <FindingStatusMark
                  code={selected.statusCode}
                  label={selected.statusLabel}
                  point={selected.point}
                />
                <NeutralMark emphasized={selected.followUpStatus === "CLOSED"}>
                  {FINDING_FOLLOW_UP_LABELS[selected.followUpStatus]}
                </NeutralMark>
                {selected.isOverdue ? (
                  <span className="text-[13px] font-semibold text-danger">
                    Lewat tenggat
                  </span>
                ) : null}
              </div>
              <p className="font-semibold text-ink">{selected.questionText}</p>
              {selected.description ? (
                <p className="text-ink">
                  <strong>Temuan:</strong> {selected.description}
                </p>
              ) : null}
              <p className="text-[13px] text-ink-soft tabular-nums">
                Tanggal NCA: {formatDateWib(selected.ncaDate)} | Tenggat:{" "}
                {formatDateWib(selected.dueDate)}
                {selected.reAuditDate
                  ? ` | Jadwal Re-audit: ${formatDateWib(selected.reAuditDate)}`
                  : ""}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[13px] font-semibold text-ink">
                Bukti Perbaikan ({selected.evidences.length})
              </p>
              {selected.evidences.length === 0 ? (
                <p className="text-[13px] text-ink-soft">
                  Belum ada bukti perbaikan yang dilampirkan.
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-control border border-line bg-surface">
                  {selected.evidences.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {ev.type === "FILE" ? (
                          <FileIcon size={14} className="shrink-0 text-ink-soft" />
                        ) : (
                          <LinkIcon size={14} className="shrink-0 text-ink-soft" />
                        )}
                        <span className="truncate font-semibold text-ink">
                          {ev.type === "FILE"
                            ? `${ev.originalName} (${formatBytes(ev.sizeBytes)})`
                            : ev.description || ev.url}
                        </span>
                      </div>
                      {ev.type === "FILE" ? (
                        <a
                          href={`/api/evidence/${ev.id}?preview=1`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[12px] font-semibold text-accent underline shrink-0"
                        >
                          Buka berkas
                        </a>
                      ) : (
                        <a
                          href={ev.url ?? "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[12px] font-semibold text-accent underline shrink-0"
                        >
                          Buka tautan
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {selected.canUpdateMitigation ? (
                <div className="grid gap-3 md:grid-cols-2 pt-1">
                  <form
                    onSubmit={handleUploadFixFile}
                    className="space-y-2 rounded-control border border-line bg-paper p-3"
                  >
                    <p className="text-[12px] font-semibold text-ink">
                      Unggah berkas bukti perbaikan
                    </p>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.pptx,.doc,.xls"
                      onChange={(e) =>
                        setFileToUpload(e.target.files?.[0] ?? null)
                      }
                      className="block w-full text-[12px]"
                      required
                    />
                    <p className="text-[12px] text-ink-soft">
                      Maksimal ukuran berkas:{" "}
                      <strong className="text-ink">
                        {maxEvidenceFileSizeMb} MB
                      </strong>
                      . Format: PDF, PNG, JPG, WebP, Word, Excel, PowerPoint.
                    </p>
                    <Input
                      placeholder="Keterangan berkas"
                      value={fileDesc}
                      onChange={(e) => setFileDesc(e.target.value)}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      type="submit"
                      disabled={isPending || !fileToUpload}
                    >
                      Unggah
                    </Button>
                  </form>

                  <form
                    onSubmit={handleAddFixLink}
                    className="space-y-2 rounded-control border border-line bg-paper p-3"
                  >
                    <p className="text-[12px] font-semibold text-ink">
                      Tambah tautan bukti perbaikan
                    </p>
                    <Input
                      type="url"
                      placeholder="https://..."
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      required
                    />
                    <Input
                      placeholder="Keterangan tautan (wajib)"
                      value={linkDesc}
                      onChange={(e) => setLinkDesc(e.target.value)}
                      required
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      type="submit"
                      disabled={isPending}
                    >
                      Simpan tautan
                    </Button>
                  </form>
                </div>
              ) : null}
            </div>

            {selected.canUpdateMitigation ? (
              <div className="space-y-3 border-t border-line pt-4">
                <p className="text-[14px] font-semibold text-ink">
                  Rencana Mitigasi & Pengajuan Verifikasi (Auditee)
                </p>
                <Field id="f-pic" label="Nama PIC Perbaikan" required>
                  <Input
                    id="f-pic"
                    value={picName}
                    onChange={(e) => setPicName(e.target.value)}
                    required
                  />
                </Field>
                <Field id="f-mit" label="Rencana Mitigasi / Tindakan Perbaikan" required>
                  <Textarea
                    id="f-mit"
                    value={mitigationPlan}
                    onChange={(e) => setMitigationPlan(e.target.value)}
                    required
                  />
                </Field>
                <Field id="f-prog" label="Catatan progres terbaru (opsional)">
                  <Input
                    id="f-prog"
                    value={progressNote}
                    onChange={(e) => setProgressNote(e.target.value)}
                    placeholder="Contoh: Revisi SOP telah disetujui Kepala Divisi"
                  />
                </Field>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="secondary"
                    disabled={isPending}
                    onClick={() => handleSaveMitigation(false)}
                  >
                    Simpan progres
                  </Button>
                  <Button
                    variant="primary"
                    disabled={isPending}
                    onClick={() => handleSaveMitigation(true)}
                  >
                    Ajukan verifikasi ke auditor
                  </Button>
                </div>
              </div>
            ) : null}

            {selected.canVerify ? (
              <div className="space-y-3 border-t border-line pt-4">
                <p className="text-[14px] font-semibold text-ink">
                  Verifikasi Penutupan Temuan (Auditor)
                </p>
                <Field
                  id="f-ver"
                  label="Catatan verifikasi (wajib bila mengembalikan perbaikan)"
                >
                  <Textarea
                    id="f-ver"
                    value={verificationNote}
                    onChange={(e) => setVerificationNote(e.target.value)}
                    className="min-h-[64px]"
                  />
                </Field>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="danger"
                    disabled={isPending}
                    onClick={() => handleVerify("REOPEN")}
                  >
                    Kembalikan perbaikan
                  </Button>
                  <Button
                    variant="primary"
                    disabled={isPending}
                    onClick={() => handleVerify("CLOSE")}
                  >
                    Verifikasi & tutup temuan
                  </Button>
                </div>
              </div>
            ) : null}

            {selected.progressLogs.length > 0 ? (
              <div className="border-t border-line pt-3 space-y-1.5">
                <p className="text-[13px] font-semibold text-ink">
                  Riwayat Progres
                </p>
                <ul className="space-y-1 text-[13px] text-ink-soft">
                  {selected.progressLogs.map((log) => (
                    <li key={log.id} className="tabular-nums">
                      <span className="font-semibold text-ink">
                        {formatDateTimeWib(log.createdAt)}:
                      </span>{" "}
                      {log.note}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
