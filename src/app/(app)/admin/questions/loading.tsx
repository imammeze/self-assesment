import { StateNotice } from "@/components/ui/StateNotice";

export default function QuestionsLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat bank pertanyaan..."
      description="Sedang mengambil daftar pertanyaan, pilihan jawaban, dan filter."
    />
  );
}
