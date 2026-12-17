import { describe, expect, it } from "vitest";
import {
  getDefaultReopenEndDate,
  getWibDateString,
  shouldAutoClosePeriod,
  validateAutoCloseEndDate,
} from "./lifecycle";

describe("period auto-close & reopen lifecycle (WIB)", () => {
  it("menutup otomatis hanya setelah hari endDate berakhir di zona waktu WIB", () => {
    const endDate = new Date("2026-01-05T00:00:00.000Z");

    // 5 Jan 2026 23:59:59 WIB = 5 Jan 2026 16:59:59 UTC
    const beforeMidnightWib = new Date("2026-01-05T16:59:59.000Z");
    expect(getWibDateString(beforeMidnightWib)).toBe("2026-01-05");
    expect(
      shouldAutoClosePeriod(
        { status: "OPEN", autoCloseOnEndDate: true, endDate },
        beforeMidnightWib
      )
    ).toBe(false);

    // 6 Jan 2026 00:00:00 WIB = 5 Jan 2026 17:00:00 UTC
    const afterMidnightWib = new Date("2026-01-05T17:00:00.000Z");
    expect(getWibDateString(afterMidnightWib)).toBe("2026-01-06");
    expect(
      shouldAutoClosePeriod(
        { status: "OPEN", autoCloseOnEndDate: true, endDate },
        afterMidnightWib
      )
    ).toBe(true);

    // Jika autoCloseOnEndDate nonaktif atau bukan OPEN, tidak otomatis tutup
    expect(
      shouldAutoClosePeriod(
        { status: "OPEN", autoCloseOnEndDate: false, endDate },
        afterMidnightWib
      )
    ).toBe(false);
    expect(
      shouldAutoClosePeriod(
        { status: "DRAFT", autoCloseOnEndDate: true, endDate },
        afterMidnightWib
      )
    ).toBe(false);
  });

  it("memvalidasi tanggal selesai baru saat membuka kembali periode auto-close", () => {
    const now = new Date("2026-01-06T03:00:00.000Z"); // 2026-01-06 10:00 WIB

    expect(
      validateAutoCloseEndDate(
        { autoCloseOnEndDate: true, endDate: "2026-01-05" },
        now
      )
    ).toMatch(/minimal hari ini/i);

    expect(
      validateAutoCloseEndDate(
        { autoCloseOnEndDate: true, endDate: "2026-01-06" },
        now
      )
    ).toBeNull();

    expect(
      validateAutoCloseEndDate(
        { autoCloseOnEndDate: false, endDate: "2026-01-05" },
        now
      )
    ).toBeNull();

    expect(
      getDefaultReopenEndDate("2026-01-05", true, now)
    ).toBe("2026-01-06");
    expect(
      getDefaultReopenEndDate("2026-01-10", true, now)
    ).toBe("2026-01-10");
    expect(
      getDefaultReopenEndDate("2026-01-05", false, now)
    ).toBe("2026-01-05");
  });
});
