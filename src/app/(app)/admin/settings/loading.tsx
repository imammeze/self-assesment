import { StateNotice } from "@/components/ui/StateNotice";

export default function AuditSettingsLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat pengaturan sistem audit..."
      description="Sedang mengambil parameter konfigurasi sistem audit."
    />
  );
}
