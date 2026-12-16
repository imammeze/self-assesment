"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function PeriodsError({ reset }: { reset: () => void }) {
  return (
    <StateNotice
      tone="error"
      title="Gagal memuat periode"
      description="Data periode tidak dapat dibaca saat ini. Coba muat ulang halaman."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Muat ulang
        </Button>
      }
    />
  );
}
