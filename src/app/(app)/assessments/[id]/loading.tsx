import { StateNotice } from "@/components/ui/StateNotice";

export default function AssessmentDetailLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat lembar kerja assessment..."
      description="Sedang mengambil daftar klausul, pertanyaan, jawaban, dan evidence."
    />
  );
}
