import Image from "next/image";
import { redirect } from "next/navigation";
import { APP_NAME } from "@/lib/labels";
import { getCurrentUser } from "@/lib/rbac";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/dashboard");
  }

  return (
    <main className="min-h-screen bg-paper px-4 py-12 flex flex-col items-center justify-center">
      <div className="w-full max-w-[400px] rounded-panel border border-line bg-surface px-6 py-7">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src="/icon.png"
            alt="Logo MTM"
            width={64}
            height={64}
            className="h-16 w-16 object-contain"
            priority
          />
          <h1 className="mt-3 font-serif text-[26px] font-semibold leading-tight text-ink">
            {APP_NAME}
          </h1>
          <p className="mt-1 text-[13px] text-ink-soft">
            Audit internal ISO dan pemantauan tindak lanjut temuan
          </p>
        </div>

        <LoginForm />

        <p className="mt-5 border-t border-line pt-4 text-[12px] text-ink-soft">
          Akun dibuat oleh Admin sistem. Bila lupa kata sandi, hubungi Admin
          untuk menerbitkan tautan atur ulang.
        </p>
      </div>
    </main>
  );
}
