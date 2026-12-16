import { StateNotice } from "@/components/ui/StateNotice";

export default function StandardsLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat standar ISO..."
      description="Sedang mengambil daftar standar, kategori, klausul, dan kriteria temuan."
    />
  );
}
