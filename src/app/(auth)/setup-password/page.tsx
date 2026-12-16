import Image from "next/image";
import Link from "next/link";
import { APP_NAME } from "@/lib/labels";
import { StateNotice } from "@/components/ui/StateNotice";
import { SetupPasswordForm } from "./SetupPasswordForm";

export default async function SetupPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  return (
    <main className="min-h-screen bg-paper px-4 py-12 flex flex-col items-center justify-center">
      <div className="w-full max-w-[420px] rounded-panel border border-line bg-surface px-6 py-7">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src="/icon.png"
            alt="Logo MTM"
            width={56}
            height={56}
            className="h-14 w-14 object-contain"
          />
          <h1 className="mt-3 font-serif text-[24px] font-semibold leading-tight text-ink">
            Atur Kata Sandi {APP_NAME}
          </h1>
        </div>

        {token ? (
          <SetupPasswordForm token={token} />
        ) : (
          <StateNotice
            tone="error"
            title="Tautan tidak lengkap"
            description="Token pengaturan kata sandi tidak ditemukan di alamat ini. Minta Admin mengirim ulang tautan undangan atau atur ulang."
            action={
              <Link
                href="/login"
                className="text-[14px] font-semibold text-accent underline"
              >
                Kembali ke halaman masuk
              </Link>
            }
          />
        )}
      </div>
    </main>
  );
}
