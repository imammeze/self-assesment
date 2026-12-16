import { StateNotice } from "@/components/ui/StateNotice";

export default function FindingsLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat daftar temuan..."
      description="Sedang mengambil temuan audit dan status tindak lanjut."
    />
  );
}
