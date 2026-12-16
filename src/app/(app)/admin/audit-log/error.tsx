"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function AuditLogError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <StateNotice
      tone="error"
      title="Audit log tidak dapat dimuat"
      description="Terjadi gangguan saat membaca riwayat audit log. Coba muat ulang halaman ini."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Coba muat ulang
        </Button>
      }
    />
  );
}
