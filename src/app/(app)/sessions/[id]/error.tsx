"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function AuditeeSessionDetailError({
  reset,
}: {
  reset: () => void;
}) {
  return (
    <StateNotice
      tone="error"
      title="Detail sesi gagal dimuat"
      description="Terjadi kendala saat mengambil data sesi self assessment. Coba muat ulang halaman."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Muat ulang
        </Button>
      }
    />
  );
}
