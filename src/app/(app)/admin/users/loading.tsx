import { StateNotice } from "@/components/ui/StateNotice";

export default function UsersLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat daftar akun..."
      description="Sedang mengambil data pengguna, departemen, dan kompetensi auditor."
    />
  );
}
