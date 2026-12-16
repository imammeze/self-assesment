"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function QuestionsError({ reset }: { reset: () => void }) {
  return (
    <StateNotice
      tone="error"
      title="Bank pertanyaan gagal dimuat"
      description="Terjadi gangguan saat membaca daftar pertanyaan. Coba muat ulang halaman ini."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Muat ulang
        </Button>
      }
    />
  );
}
