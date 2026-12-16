"use client";

import { Button } from "@/components/ui/Button";
import { StateNotice } from "@/components/ui/StateNotice";

export default function DashboardError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <StateNotice
      tone="error"
      title="Dashboard gagal dimuat"
      description="Terjadi kendala saat mengambil data penilaian. Coba muat ulang beberapa saat lagi."
      action={
        <Button variant="secondary" onClick={() => reset()}>
          Muat ulang
        </Button>
      }
    />
  );
}
