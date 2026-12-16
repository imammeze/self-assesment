"use client";

import {
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { loginAction } from "@/modules/auth";

export function LoginForm() {
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  function handleEmailKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      passwordInputRef.current?.focus();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    startTransition(async () => {
      const result = await loginAction({ email, password });
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      window.location.assign(result.data.redirectTo);
    });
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
        id="login-email"
        label="Email organisasi"
        error={fieldErrors.email}
        required
      >
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          enterKeyHint="next"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={handleEmailKeyDown}
          hasError={Boolean(fieldErrors.email)}
          placeholder="Masukkan Email Anda"
          disabled={isPending}
          required
        />
      </Field>

      <Field
        id="login-password"
        label="Kata sandi"
        error={fieldErrors.password}
        required
      >
        <PasswordInput
          ref={passwordInputRef}
          id="login-password"
          name="password"
          autoComplete="current-password"
          enterKeyHint="go"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hasError={Boolean(fieldErrors.password)}
          placeholder="Masukkan Kata Sandi Anda"
          disabled={isPending}
          required
        />
      </Field>

      <div className="pt-1">
        <Button
          type="submit"
          variant="primary"
          disabled={isPending}
          className="w-full"
        >
          {isPending ? "Memeriksa akun..." : "Masuk"}
        </Button>
      </div>
    </form>
  );
}
