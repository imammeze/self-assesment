"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function FindingCriteriaError({ reset }: { reset: () => void }) {
  return (
    <StateNotice
      tone="error"
      title="Gagal memuat kriteria temuan"
      description="Terjadi kendala saat membaca data kriteria temuan. Coba muat ulang halaman ini."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Muat ulang
        </Button>
      }
    />
  );
}
