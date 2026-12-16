"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function AssessmentDetailError({
  reset,
}: {
  reset: () => void;
}) {
  return (
    <StateNotice
      tone="error"
      title="Lembar kerja assessment gagal dimuat"
      description="Terjadi kendala saat membaca data assessment. Coba muat ulang halaman."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Muat ulang
        </Button>
      }
    />
  );
}
