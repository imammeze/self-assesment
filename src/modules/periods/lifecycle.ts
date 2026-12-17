import type { PeriodStatusKey } from "@/lib/labels";

const wibDatePartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getWibDateString(now: Date = new Date()): string {
  const parts = wibDatePartsFormatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function toDateStringUtc(value: Date | string): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toISOString().slice(0, 10);
}

export function getWibTodayCutoffUtcDate(now: Date = new Date()): Date {
  return new Date(`${getWibDateString(now)}T00:00:00.000Z`);
}

// PRD & aturan waktu WIB: jika endDate 5 Januari, periode tetap buka sampai 5 Jan 23:59:59 WIB
// dan otomatis ditutup mulai 6 Jan 00:00:00 WIB.
export function shouldAutoClosePeriod(
  period: {
    status: PeriodStatusKey;
    autoCloseOnEndDate: boolean;
    endDate: Date | string;
  },
  now: Date = new Date()
): boolean {
  if (period.status !== "OPEN" || !period.autoCloseOnEndDate) {
    return false;
  }
  return getWibDateString(now) > toDateStringUtc(period.endDate);
}

export function validateAutoCloseEndDate(
  input: {
    autoCloseOnEndDate: boolean;
    endDate: Date | string;
  },
  now: Date = new Date()
): string | null {
  if (!input.autoCloseOnEndDate) {
    return null;
  }
  const todayWib = getWibDateString(now);
  const endStr = toDateStringUtc(input.endDate);
  if (endStr < todayWib) {
    return "Karena penutupan otomatis aktif, tanggal selesai minimal hari ini agar periode tidak langsung tertutup kembali.";
  }
  return null;
}

export function getDefaultReopenEndDate(
  currentEndDate: Date | string,
  autoCloseOnEndDate: boolean,
  now: Date = new Date()
): string {
  const current = toDateStringUtc(currentEndDate);
  if (!autoCloseOnEndDate) {
    return current;
  }
  const todayWib = getWibDateString(now);
  return current >= todayWib ? current : todayWib;
}
