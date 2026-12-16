import { StateNotice } from "@/components/ui/StateNotice";

export default function AuditLogLoading() {
  return (
    <StateNotice
      tone="loading"
      title="Memuat audit log..."
      description="Sedang mengambil riwayat aktivitas terbaru dari basis data."
    />
  );
}
