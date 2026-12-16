import { StateNotice } from "@/components/ui/StateNotice";

export default function OrganizationLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat struktur organisasi..."
      description="Sedang membaca daftar direktorat, divisi, dan departemen."
    />
  );
}
