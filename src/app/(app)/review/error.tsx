"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function ReviewError({ reset }: { reset: () => void }) {
  return (
    <StateNotice
      tone="error"
      title="Gagal memuat antrean tinjauan"
      description="Data antrean auditor tidak dapat dibaca saat ini. Coba muat ulang."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Muat ulang
        </Button>
      }
    />
  );
}
