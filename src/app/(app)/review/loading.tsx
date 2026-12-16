import { StateNotice } from "@/components/ui/StateNotice";

export default function ReviewLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat antrean tinjauan..."
      description="Sedang mengambil daftar assessment sesuai jadwal audit Anda."
    />
  );
}
