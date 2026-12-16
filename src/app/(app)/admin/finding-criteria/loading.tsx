import { StateNotice } from "@/components/ui/StateNotice";

export default function FindingCriteriaLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat kriteria temuan..."
      description="Sedang mengambil legenda poin dan definisi status temuan."
    />
  );
}
