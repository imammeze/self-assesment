"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { FindingStatusKey } from "@/lib/labels";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { FindingStatusMark, NeutralMark } from "@/components/ui/StatusMark";
import { updateFindingStatusConfigAction } from "@/modules/standards/actions";

export interface FindingStatusItem {
  id: string;
  code: FindingStatusKey;
  label: string;
  point: number;
  definition: string;
  requiredAction: string;
  requiresNca: boolean;
  requiresReAudit: boolean;
}

export function FindingCriteriaManager({
  findingStatuses,
}: {
  findingStatuses: FindingStatusItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const [editing, setEditing] = useState<FindingStatusItem | null>(null);
  const [label, setLabel] = useState("");
  const [point, setPoint] = useState("");
  const [definition, setDefinition] = useState("");
  const [requiredAction, setRequiredAction] = useState("");
  const [requiresNca, setRequiresNca] = useState(false);
  const [requiresReAudit, setRequiresReAudit] = useState(false);

  function openEditDialog(item: FindingStatusItem) {
    setEditing(item);
    setLabel(item.label);
    setPoint(String(item.point));
    setDefinition(item.definition);
    setRequiredAction(item.requiredAction);
    setRequiresNca(item.requiresNca);
    setRequiresReAudit(item.requiresReAudit);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;

    setMessage(null);
    startTransition(async () => {
      const res = await updateFindingStatusConfigAction({
        id: editing.id,
        label,
        point: Number(point) || editing.point,
        definition,
        requiredAction,
        requiresNca,
        requiresReAudit,
      });

      if (!res.ok) {
        setMessage({
          tone: "err",
          text: res.error ?? "Gagal menyimpan kriteria temuan.",
        });
        return;
      }

      setMessage({
        tone: "ok",
        text: `Kriteria temuan ${label} disimpan.`,
      });
      setEditing(null);
      router.refresh();
    });
  }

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

      <div className="w-full overflow-x-auto rounded-panel border border-line bg-surface">
        <table className="w-full border-collapse text-left text-[14px]">
          <caption className="sr-only">
            Tabel legenda poin dan kriteria temuan audit
          </caption>
          <thead>
            <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
              <th scope="col" className="px-3 py-2.5 whitespace-nowrap w-44">
                Status & Poin
              </th>
              <th scope="col" className="px-3 py-2.5 min-w-[240px]">
                Definisi Kriteria
              </th>
              <th scope="col" className="px-3 py-2.5 min-w-[240px]">
                Tindakan yang Diperlukan
              </th>
              <th scope="col" className="px-3 py-2.5 whitespace-nowrap w-44">
                Ketentuan
              </th>
              <th scope="col" className="px-3 py-2.5 whitespace-nowrap w-24">
                Aksi
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {findingStatuses.map((item) => (
              <tr
                key={item.id}
                className="align-top hover:bg-paper/60 transition-colors duration-100"
              >
                <td className="px-3 py-3 whitespace-nowrap">
                  <FindingStatusMark
                    code={item.code}
                    label={item.label}
                    point={item.point}
                  />
                </td>
                <td className="px-3 py-3 text-ink leading-snug">
                  {item.definition}
                </td>
                <td className="px-3 py-3 text-ink-soft leading-snug">
                  {item.requiredAction}
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-col items-start gap-1">
                    {item.requiresNca ? (
                      <NeutralMark>Wajib NCA & tenggat</NeutralMark>
                    ) : null}
                    {item.requiresReAudit ? (
                      <NeutralMark>Re-audit otomatis</NeutralMark>
                    ) : null}
                    {!item.requiresNca && !item.requiresReAudit ? (
                      <span className="text-[13px] text-ink-soft">
                        Tanpa NCA
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="px-3 py-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={isPending}
                    onClick={() => openEditDialog(item)}
                  >
                    Ubah
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing ? `Ubah Kriteria: ${editing.label}` : "Ubah Kriteria"}
        description="Perubahan berlaku untuk penanda status dan acuan auditor."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {editing ? (
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-ink-soft">Pratinjau:</span>
              <FindingStatusMark
                code={editing.code}
                label={label || editing.label}
                point={Number(point) || editing.point}
              />
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="edit-fs-label" label="Label status" required>
              <Input
                id="edit-fs-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
              />
            </Field>
            <Field id="edit-fs-point" label="Poin" required>
              <Input
                id="edit-fs-point"
                type="number"
                min={1}
                max={100}
                value={point}
                onChange={(e) => setPoint(e.target.value)}
                required
              />
            </Field>
          </div>

          <div className="flex flex-wrap gap-5">
            <label className="inline-flex items-center gap-2 text-[14px] text-ink">
              <input
                type="checkbox"
                checked={requiresNca}
                onChange={(e) => setRequiresNca(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              Wajib NCA & tenggat
            </label>
            <label className="inline-flex items-center gap-2 text-[14px] text-ink">
              <input
                type="checkbox"
                checked={requiresReAudit}
                onChange={(e) => setRequiresReAudit(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              Wajib re-audit otomatis
            </label>
          </div>

          <Field id="edit-fs-def" label="Definisi kriteria" required>
            <Textarea
              id="edit-fs-def"
              value={definition}
              onChange={(e) => setDefinition(e.target.value)}
              className="min-h-[84px]"
              required
            />
          </Field>

          <Field id="edit-fs-act" label="Tindakan yang diperlukan" required>
            <Textarea
              id="edit-fs-act"
              value={requiredAction}
              onChange={(e) => setRequiredAction(e.target.value)}
              className="min-h-[84px]"
              required
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan kriteria"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
