"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { changePasswordAction } from "@/modules/auth";

export function ChangePasswordForm() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await changePasswordAction({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess("Kata sandi berhasil diperbarui.");
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="max-w-md space-y-4 rounded-panel border border-line bg-surface p-5"
    >
      {error ? (
        <div
          role="alert"
          className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2 text-[14px] text-danger"
        >
          {error}
        </div>
      ) : null}

      {success ? (
        <div
          role="status"
          className="rounded-control border border-success-text/40 bg-status-compliance-bg px-3 py-2 text-[14px] text-success-text"
        >
          {success}
        </div>
      ) : null}

      <Field
        id="current-password"
        label="Kata sandi saat ini"
        error={fieldErrors.currentPassword}
        required
      >
        <PasswordInput
          id="current-password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          hasError={Boolean(fieldErrors.currentPassword)}
          disabled={isPending}
          required
        />
      </Field>

      <Field
        id="new-password"
        label="Kata sandi baru"
        hint="Minimal 8 karakter."
        error={fieldErrors.newPassword}
        required
      >
        <PasswordInput
          id="new-password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          hasError={Boolean(fieldErrors.newPassword)}
          disabled={isPending}
          required
        />
      </Field>

      <Field
        id="confirm-password"
        label="Ulangi kata sandi baru"
        error={fieldErrors.confirmPassword}
        required
      >
        <PasswordInput
          id="confirm-password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          hasError={Boolean(fieldErrors.confirmPassword)}
          disabled={isPending}
          required
        />
      </Field>

      <Button type="submit" variant="primary" disabled={isPending}>
        {isPending ? "Menyimpan..." : "Simpan kata sandi"}
      </Button>
    </form>
  );
}
