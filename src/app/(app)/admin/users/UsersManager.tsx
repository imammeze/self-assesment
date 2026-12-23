"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input } from "@/components/ui/Field";
import { NeutralMark } from "@/components/ui/StatusMark";
import {
  createUserAction,
  deleteUserAction,
  issueResetLinkAction,
  toggleUserActiveAction,
  updateUserAction,
} from "@/modules/users/actions";

interface OrgUnitRef {
  id: string;
  type: "DIRECTORATE" | "DIVISION" | "DEPARTMENT";
  code: string;
  name: string;
}

interface StdRef {
  id: string;
  code: string;
  name: string;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
  orgUnits: Array<{ orgUnit: OrgUnitRef }>;
  competencies: Array<{ standard: StdRef }>;
}

export function UsersManager({
  users,
  orgUnits,
  standards,
  currentAdminId,
}: {
  users: UserRow[];
  orgUnits: OrgUnitRef[];
  standards: StdRef[];
  currentAdminId: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);

  // Create form state
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [initialPassword, setInitialPassword] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [unitIds, setUnitIds] = useState<string[]>([]);
  const [stdIds, setStdIds] = useState<string[]>([]);

  // Edit modal state
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editIsAdmin, setEditIsAdmin] = useState(false);
  const [editUnitIds, setEditUnitIds] = useState<string[]>([]);
  const [editStdIds, setEditStdIds] = useState<string[]>([]);

  // Delete modal state
  const [deletingUser, setDeletingUser] = useState<UserRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function toggleValue(list: string[], id: string): string[] {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  function openEdit(u: UserRow) {
    setEditing(u);
    setEditName(u.name);
    setEditIsAdmin(u.isAdmin);
    setEditUnitIds(u.orgUnits.map((d) => d.orgUnit.id));
    setEditStdIds(u.competencies.map((c) => c.standard.id));
  }

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setGeneratedLink(null);
    startTransition(async () => {
      const res = await createUserAction({
        name,
        email,
        initialPassword: initialPassword || undefined,
        isAdmin,
        orgUnitIds: unitIds,
        competencyStandardIds: stdIds,
      });
      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        return;
      }
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setGeneratedLink(`${origin}${res.data.setupPath}`);
      setMessage({
        tone: "ok",
        text: `Akun ${email} berhasil dibuat. Salin tautan pengaturan kata sandi di bawah.`,
      });
      setCreateOpen(false);
      setName("");
      setEmail("");
      setInitialPassword("");
      setIsAdmin(false);
      setUnitIds([]);
      setStdIds([]);
      router.refresh();
    });
  }

  function handleUpdate(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setMessage(null);
    startTransition(async () => {
      const res = await updateUserAction({
        id: editing.id,
        name: editName,
        isAdmin: editIsAdmin,
        orgUnitIds: editUnitIds,
        competencyStandardIds: editStdIds,
      });
      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        return;
      }
      setMessage({
        tone: "ok",
        text: `Peran akun ${editing.email} diperbarui.`,
      });
      setEditing(null);
      router.refresh();
    });
  }

  function handleIssueReset(u: UserRow) {
    setMessage(null);
    setGeneratedLink(null);
    startTransition(async () => {
      const res = await issueResetLinkAction({ id: u.id });
      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        return;
      }
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setGeneratedLink(`${origin}${res.data.setupPath}`);
      setMessage({
        tone: "ok",
        text: `Tautan atur ulang kata sandi (berlaku 24 jam) diterbitkan untuk ${u.email}.`,
      });
    });
  }

  function handleToggleActive(u: UserRow) {
    setMessage(null);
    startTransition(async () => {
      const res = await toggleUserActiveAction({
        id: u.id,
        isActive: !u.isActive,
      });
      if (!res.ok) {
        setMessage({ tone: "err", text: res.error });
        return;
      }
      setMessage({
        tone: "ok",
        text: `Akun ${u.email} ${!u.isActive ? "diaktifkan" : "dinonaktifkan dan seluruh sesinya dicabut"}.`,
      });
      router.refresh();
    });
  }

  function handleConfirmDelete() {
    if (!deletingUser) return;
    const targetUser = deletingUser;
    setDeleteError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await deleteUserAction({ id: targetUser.id });
        if (!res.ok) {
          setDeleteError(res.error);
          return;
        }
        setDeletingUser(null);
        setMessage({
          tone: "ok",
          text: `Akun ${targetUser.email} (${targetUser.name}) berhasil dihapus.`,
        });
        router.refresh();
      } catch {
        setDeleteError("Terjadi gangguan saat menghapus akun. Silakan coba lagi.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-ink-soft">
          Satu akun boleh merangkap Auditor dan Auditee untuk departemen berbeda;
          sistem memblokir audit terhadap departemen sendiri.
        </p>
        <Button variant="primary" onClick={() => setCreateOpen(true)}>
          Tambah akun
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
          <p>{message.text}</p>
          {generatedLink ? (
            <div className="mt-2 rounded-control border border-line bg-surface p-2 text-[13px] text-ink break-all">
              {generatedLink}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-panel border border-line bg-surface">
        <table className="w-full border-collapse text-left text-[14px]">
          <thead>
            <tr className="border-b border-line bg-paper text-[13px] font-semibold text-ink-soft">
              <th className="px-3 py-2.5">Nama & Email</th>
              <th className="px-3 py-2.5">Peran</th>
              <th className="px-3 py-2.5">Unit Auditee</th>
              <th className="px-3 py-2.5">Kompetensi Auditor</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-paper/60">
                <td className="px-3 py-2.5">
                  <span className="font-semibold text-ink">{u.name}</span>
                  <span className="block text-[12px] text-ink-soft">{u.email}</span>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {u.isAdmin ? <NeutralMark emphasized>Admin</NeutralMark> : null}
                    {u.competencies.length > 0 ? <NeutralMark>Auditor</NeutralMark> : null}
                    {u.orgUnits.length > 0 ? <NeutralMark>Auditee</NeutralMark> : null}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-ink-soft">
                  {u.orgUnits.length > 0
                    ? u.orgUnits.map((d) => d.orgUnit.code).join(", ")
                    : "-"}
                </td>
                <td className="px-3 py-2.5 text-ink-soft">
                  {u.competencies.length > 0
                    ? u.competencies.map((c) => c.standard.code).join(", ")
                    : "-"}
                </td>
                <td className="px-3 py-2.5">
                  <NeutralMark emphasized={u.isActive}>
                    {u.isActive ? "Aktif" : "Nonaktif"}
                  </NeutralMark>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isPending}
                      onClick={() => openEdit(u)}
                    >
                      Ubah peran
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isPending}
                      onClick={() => handleIssueReset(u)}
                    >
                      Tautan sandi
                    </Button>
                    {u.id !== currentAdminId ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isPending}
                          onClick={() => handleToggleActive(u)}
                        >
                          {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isPending}
                          onClick={() => {
                            setDeleteError(null);
                            setDeletingUser(u);
                          }}
                        >
                          Hapus
                        </Button>
                      </>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Tambah Akun Pengguna"
        description="Akun baru akan menerima tautan pengaturan kata sandi (berlaku 24 jam). Anda juga dapat mengisi kata sandi awal opsional."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="u-name" label="Nama lengkap" required>
              <Input
                id="u-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </Field>
            <Field id="u-email" label="Email" required>
              <Input
                id="u-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </Field>
          </div>

          <Field
            id="u-pass"
            label="Kata sandi awal (opsional)"
            hint="Kosongkan untuk memakai tautan pengaturan kata sandi saja. Bila diisi, minimal 8 karakter."
          >
            <Input
              id="u-pass"
              type="password"
              value={initialPassword}
              onChange={(e) => setInitialPassword(e.target.value)}
            />
          </Field>

          <label className="inline-flex items-center gap-2 text-[14px] font-semibold text-ink">
            <input
              type="checkbox"
              checked={isAdmin}
              onChange={(e) => setIsAdmin(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            Berikan hak Admin
          </label>

          <fieldset className="space-y-2 rounded-control border border-line p-3">
            <legend className="px-1 text-[13px] font-semibold text-ink">
              Unit Auditee (Divisi / Departemen)
            </legend>
            {orgUnits.length === 0 ? (
              <p className="text-[13px] text-ink-soft">
                Belum ada unit auditee aktif. Buat Divisi atau Departemen yang
                ditandai sebagai unit auditee di menu Organisasi.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {orgUnits.map((d) => (
                  <label
                    key={d.id}
                    className="inline-flex items-center gap-2 text-[14px]"
                  >
                    <input
                      type="checkbox"
                      checked={unitIds.includes(d.id)}
                      onChange={() => setUnitIds((prev) => toggleValue(prev, d.id))}
                      className="h-4 w-4 accent-accent"
                    />
                    <span>
                      <strong>{d.code}</strong> - {d.name} (
                      {d.type === "DIVISION" ? "Divisi" : "Departemen"})
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <fieldset className="space-y-2 rounded-control border border-line p-3">
            <legend className="px-1 text-[13px] font-semibold text-ink">
              Kompetensi Standar Auditor
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {standards.map((s) => (
                <label
                  key={s.id}
                  className="inline-flex items-center gap-2 text-[14px]"
                >
                  <input
                    type="checkbox"
                    checked={stdIds.includes(s.id)}
                    onChange={() => setStdIds((prev) => toggleValue(prev, s.id))}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>
                    <strong>{s.code}</strong> - {s.name}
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
              {isPending ? "Menyimpan..." : "Buat akun"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title="Ubah Peran & Lingkup Akun"
        description={editing ? `${editing.name} (${editing.email})` : undefined}
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <Field id="edit-name" label="Nama lengkap" required>
            <Input
              id="edit-name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
            />
          </Field>

          <label className="inline-flex items-center gap-2 text-[14px] font-semibold text-ink">
            <input
              type="checkbox"
              checked={editIsAdmin}
              disabled={editing?.id === currentAdminId}
              onChange={(e) => setEditIsAdmin(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            Hak Admin
          </label>

          <fieldset className="space-y-2 rounded-control border border-line p-3">
            <legend className="px-1 text-[13px] font-semibold text-ink">
              Unit Auditee (Divisi / Departemen)
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {orgUnits.map((d) => (
                <label
                  key={d.id}
                  className="inline-flex items-center gap-2 text-[14px]"
                >
                  <input
                    type="checkbox"
                    checked={editUnitIds.includes(d.id)}
                    onChange={() =>
                      setEditUnitIds((prev) => toggleValue(prev, d.id))
                    }
                    className="h-4 w-4 accent-accent"
                  />
                  <span>
                    <strong>{d.code}</strong> - {d.name} (
                    {d.type === "DIVISION" ? "Divisi" : "Departemen"})
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2 rounded-control border border-line p-3">
            <legend className="px-1 text-[13px] font-semibold text-ink">
              Kompetensi Standar Auditor
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {standards.map((s) => (
                <label
                  key={s.id}
                  className="inline-flex items-center gap-2 text-[14px]"
                >
                  <input
                    type="checkbox"
                    checked={editStdIds.includes(s.id)}
                    onChange={() =>
                      setEditStdIds((prev) => toggleValue(prev, s.id))
                    }
                    className="h-4 w-4 accent-accent"
                  />
                  <span>
                    <strong>{s.code}</strong> - {s.name}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? "Menyimpan..." : "Simpan perubahan"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deletingUser)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingUser(null);
            setDeleteError(null);
          }
        }}
        title="Hapus Akun Pengguna"
        description={
          deletingUser
            ? `${deletingUser.name} (${deletingUser.email})`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        {deletingUser ? (
          <div className="space-y-4">
            <p className="text-[14px] text-ink">
              Anda akan menghapus akun <strong>{deletingUser.name}</strong> (
              {deletingUser.email}) secara permanen.
            </p>
            <p className="rounded-control border border-line bg-paper px-3 py-2 text-[13px] text-ink-soft">
              Akun hanya dapat dihapus jika belum pernah memiliki penugasan
              auditor maupun riwayat pengerjaan atau tinjauan audit.
            </p>

            {deleteError ? (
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
                onClick={() => setDeletingUser(null)}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                disabled={isPending}
                onClick={handleConfirmDelete}
              >
                {isPending ? "Menghapus..." : "Hapus akun"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
