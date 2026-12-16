import { StateNotice } from "@/components/ui/StateNotice";

export default function PeriodsLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat periode penilaian..."
      description="Sedang mengambil daftar periode, assessment departemen, dan penugasan auditor."
    />
  );
}
