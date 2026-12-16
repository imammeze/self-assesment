"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function StandardsError({ reset }: { reset: () => void }) {
  return (
    <StateNotice
      tone="error"
      title="Gagal memuat data standar"
      description="Terjadi kendala saat membaca data standar ISO. Coba muat ulang halaman ini."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Muat ulang
        </Button>
      }
    />
  );
}
