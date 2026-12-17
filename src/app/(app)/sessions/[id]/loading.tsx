import { StateNotice } from "@/components/ui/StateNotice";

export default function AuditeeSessionDetailLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat detail sesi self assessment..."
      description="Sedang mengambil ringkasan kategori dan status pengisian."
    />
  );
}
