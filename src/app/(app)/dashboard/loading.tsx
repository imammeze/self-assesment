import { StateNotice } from "@/components/ui/StateNotice";

export default function DashboardLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat dashboard..."
      description="Sedang menyiapkan ringkasan penilaian dan daftar tindak lanjut."
    />
  );
}
