import { describe, expect, it } from "vitest";
import { getUserDeleteBlockReason } from "./delete-guard";

const EMPTY_COUNTS = {
  auditorAssignmentsCount: 0,
  answersCount: 0,
  evidencesCount: 0,
  findingsCount: 0,
  findingProgressCount: 0,
};

describe("getUserDeleteBlockReason", () => {
  it("mengizinkan hapus akun baru yang belum memiliki riwayat audit", () => {
    const reason = getUserDeleteBlockReason({
      targetUserId: "user-2",
      currentAdminId: "admin-1",
      isTargetActiveAdmin: false,
      activeAdminCount: 1,
      counts: EMPTY_COUNTS,
    });
    expect(reason).toBeNull();
  });

  it("memblokir penghapusan akun yang sedang digunakan sendiri atau admin aktif terakhir", () => {
    const selfReason = getUserDeleteBlockReason({
      targetUserId: "admin-1",
      currentAdminId: "admin-1",
      isTargetActiveAdmin: true,
      activeAdminCount: 2,
      counts: EMPTY_COUNTS,
    });
    expect(selfReason).toMatch(/sedang Anda gunakan/);

    const lastAdminReason = getUserDeleteBlockReason({
      targetUserId: "admin-2",
      currentAdminId: "admin-1",
      isTargetActiveAdmin: true,
      activeAdminCount: 1,
      counts: EMPTY_COUNTS,
    });
    expect(lastAdminReason).toMatch(/satu-satunya Admin aktif/);
  });

  it("memblokir penghapusan akun yang sudah memiliki penugasan atau riwayat transaksi audit", () => {
    const reason = getUserDeleteBlockReason({
      targetUserId: "user-2",
      currentAdminId: "admin-1",
      isTargetActiveAdmin: false,
      activeAdminCount: 2,
      counts: {
        auditorAssignmentsCount: 1,
        answersCount: 3,
        evidencesCount: 2,
        findingsCount: 0,
        findingProgressCount: 0,
      },
    });
    expect(reason).toContain("1 penugasan auditor");
    expect(reason).toContain("3 jawaban atau tinjauan assessment");
    expect(reason).toContain("2 berkas atau tautan evidence");
    expect(reason).toContain("Nonaktifkan");
  });
});
