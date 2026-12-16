import { requireAuth } from "@/lib/rbac";
import { ChangePasswordForm } from "./ChangePasswordForm";

export default async function AccountPasswordPage() {
  const user = await requireAuth();

  return (
    <div className="max-w-[900px] space-y-5">
      <div>
        <h1 className="font-serif text-[26px] font-semibold text-ink">
          Ubah Kata Sandi
        </h1>
        <p className="mt-1 text-[14px] text-ink-soft">
          Akun aktif: {user.name} ({user.email})
        </p>
      </div>
      <ChangePasswordForm />
    </div>
  );
}
