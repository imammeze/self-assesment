"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { setupPasswordWithTokenAction } from "@/modules/auth";

export function SetupPasswordForm({ token }: { token: string }) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await setupPasswordWithTokenAction({
        token,
        newPassword,
        confirmPassword,
      });
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      setDone(true);
    });
  }

  if (done) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="rounded-control border border-success-text/40 bg-status-compliance-bg px-3 py-2.5 text-[14px] text-success-text"
        >
          Kata sandi berhasil disimpan. Silakan masuk menggunakan kata sandi baru Anda.
        </div>
        <Link
          href="/login"
          className="inline-flex w-full min-h-[40px] items-center justify-center rounded-control bg-accent px-4 py-2 text-[15px] font-semibold text-white hover:bg-accent-strong"
        >
          Buka halaman masuk
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {error ? (
        <div
          role="alert"
          className="rounded-control border border-danger bg-status-major-bg/50 px-3 py-2.5 text-[14px] text-danger"
        >
          {error}
        </div>
      ) : null}

      <Field
        id="setup-new-password"
        label="Kata sandi baru"
        hint="Minimal 8 karakter."
        error={fieldErrors.newPassword}
        required
      >
        <PasswordInput
          id="setup-new-password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          hasError={Boolean(fieldErrors.newPassword)}
          disabled={isPending}
          required
        />
      </Field>

      <Field
        id="setup-confirm-password"
        label="Ulangi kata sandi baru"
        error={fieldErrors.confirmPassword}
        required
      >
        <PasswordInput
          id="setup-confirm-password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          hasError={Boolean(fieldErrors.confirmPassword)}
          disabled={isPending}
          required
        />
      </Field>

      <Button type="submit" variant="primary" disabled={isPending} className="w-full">
        {isPending ? "Menyimpan..." : "Simpan kata sandi"}
      </Button>
    </form>
  );
}
