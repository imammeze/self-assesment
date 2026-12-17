import { describe, expect, it } from "vitest";
import {
  canAccessMonitoringDashboard,
  canUserBeAuditorForUnit,
  deriveAvailableRoles,
  evaluateAssessmentAccess,
  expandDescendantUnitIds,
  resolveActiveRole,
  type AssessmentAccessTarget,
} from "./rbac";

const baseAssessment: AssessmentAccessTarget = {
  id: "asm-1",
  orgUnitId: "dept-top",
  status: "DRAFT",
  periodStatus: "OPEN",
  auditorUserIds: ["auditor-1"],
};

describe("RBAC pemisahan peran dan kepemilikan objek (PRD 3.1, K8, K9)", () => {
  it("auditee unit A boleh melihat dan menjawab assessment unit A, tetapi tidak melihat skor opsi", () => {
    const decision = evaluateAssessmentAccess(
      {
        id: "auditee-a",
        isAdmin: false,
        orgUnitIds: ["dept-top"],
        blockedAuditUnitIds: ["dept-top"],
      },
      baseAssessment
    );

    expect(decision.canView).toBe(true);
    expect(decision.canAnswer).toBe(true);
    expect(decision.canSubmit).toBe(true);
    expect(decision.canReview).toBe(false);
    expect(decision.canSeeOptionScores).toBe(false);
  });

  it("uji negatif: auditee unit B tidak boleh melihat atau menjawab assessment unit A", () => {
    const decision = evaluateAssessmentAccess(
      {
        id: "auditee-b",
        isAdmin: false,
        orgUnitIds: ["dept-hcm"],
        blockedAuditUnitIds: ["dept-hcm"],
      },
      baseAssessment
    );

    expect(decision.canView).toBe(false);
    expect(decision.canAnswer).toBe(false);
    expect(decision.canSubmit).toBe(false);
    expect(decision.canReview).toBe(false);
    expect(decision.canSeeOptionScores).toBe(false);
  });

  it("uji negatif: auditor di luar penugasan tidak boleh melihat atau meninjau assessment", () => {
    const decision = evaluateAssessmentAccess(
      {
        id: "auditor-other",
        isAdmin: false,
        orgUnitIds: [],
        blockedAuditUnitIds: [],
      },
      { ...baseAssessment, status: "SUBMITTED" }
    );

    expect(decision.canView).toBe(false);
    expect(decision.canReview).toBe(false);
    expect(decision.canSeeOptionScores).toBe(false);
  });

  it("auditor penugasan boleh melihat, meninjau saat SUBMITTED, dan melihat nilai opsi, tetapi tidak boleh menjawab", () => {
    const decision = evaluateAssessmentAccess(
      {
        id: "auditor-1",
        isAdmin: false,
        orgUnitIds: ["dept-hcm"],
        blockedAuditUnitIds: ["dept-hcm"],
      },
      { ...baseAssessment, status: "SUBMITTED" }
    );

    expect(decision.canView).toBe(true);
    expect(decision.canAnswer).toBe(false);
    expect(decision.canSubmit).toBe(false);
    expect(decision.canReview).toBe(true);
    expect(decision.canSeeOptionScores).toBe(true);
  });

  it("uji negatif K9: akun peran ganda diblokir meninjau unitnya sendiri dan unit turunannya (Divisi -> Departemen)", () => {
    const allUnits = [
      { id: "dir-ut", parentId: null },
      { id: "div-corp", parentId: "dir-ut" },
      { id: "dept-top", parentId: "div-corp" },
      { id: "dept-hcm", parentId: "div-corp" },
      { id: "div-ops", parentId: "dir-ut" },
    ];
    const blocked = expandDescendantUnitIds(["div-corp"], allUnits);
    expect(blocked).toContain("div-corp");
    expect(blocked).toContain("dept-top");
    expect(blocked).toContain("dept-hcm");
    expect(blocked).not.toContain("div-ops");

    expect(canUserBeAuditorForUnit(blocked, "dept-top")).toBe(false);
    expect(canUserBeAuditorForUnit(blocked, "div-ops")).toBe(true);

    const decision = evaluateAssessmentAccess(
      {
        id: "dual-user",
        isAdmin: false,
        orgUnitIds: ["div-corp"],
        blockedAuditUnitIds: blocked,
      },
      {
        ...baseAssessment,
        status: "SUBMITTED",
        auditorUserIds: ["dual-user"],
      }
    );

    expect(decision.canReview).toBe(false);
    expect(decision.canSeeOptionScores).toBe(false);
  });

  it("uji negatif PRD 3.1: Admin boleh melihat semua assessment dan nilai opsi, tetapi tidak boleh menjawab atau meninjau", () => {
    const decision = evaluateAssessmentAccess(
      {
        id: "admin-1",
        isAdmin: true,
        orgUnitIds: [],
        blockedAuditUnitIds: [],
      },
      { ...baseAssessment, status: "SUBMITTED" }
    );

    expect(decision.canView).toBe(true);
    expect(decision.canSeeOptionScores).toBe(true);
    expect(decision.canAnswer).toBe(false);
    expect(decision.canSubmit).toBe(false);
    expect(decision.canReview).toBe(false);
  });

  it("auditee tidak boleh mengubah jawaban setelah status SUBMITTED atau saat periode CLOSED", () => {
    const submitted = evaluateAssessmentAccess(
      {
        id: "auditee-a",
        isAdmin: false,
        orgUnitIds: ["dept-top"],
        blockedAuditUnitIds: ["dept-top"],
      },
      { ...baseAssessment, status: "SUBMITTED" }
    );
    expect(submitted.canAnswer).toBe(false);

    const closed = evaluateAssessmentAccess(
      {
        id: "auditee-a",
        isAdmin: false,
        orgUnitIds: ["dept-top"],
        blockedAuditUnitIds: ["dept-top"],
      },
      { ...baseAssessment, status: "DRAFT", periodStatus: "CLOSED" }
    );
    expect(closed.canAnswer).toBe(false);
    expect(closed.canSeeResultSummary).toBe(false);
  });

  it("K8: ringkasan hasil unit hanya terbuka untuk Auditee setelah Dikirim/Dalam Review/Selesai, sementara skor per opsi tetap tersembunyi", () => {
    const auditeeUser = {
      id: "auditee-a",
      isAdmin: false,
      orgUnitIds: ["dept-top"],
      blockedAuditUnitIds: ["dept-top"],
    };

    const draftDecision = evaluateAssessmentAccess(auditeeUser, {
      ...baseAssessment,
      status: "DRAFT",
    });
    expect(draftDecision.canSeeResultSummary).toBe(false);
    expect(draftDecision.canSeeOptionScores).toBe(false);

    const revisionDecision = evaluateAssessmentAccess(auditeeUser, {
      ...baseAssessment,
      status: "NEEDS_REVISION",
    });
    expect(revisionDecision.canSeeResultSummary).toBe(false);

    for (const status of ["SUBMITTED", "IN_REVIEW", "COMPLETED"] as const) {
      const doneDecision = evaluateAssessmentAccess(auditeeUser, {
        ...baseAssessment,
        status,
      });
      expect(doneDecision.canSeeResultSummary).toBe(true);
      expect(doneDecision.canSeeOptionScores).toBe(false);
    }
  });

  it("penentuan peran aktif memilih preferensi yang sah atau jatuh ke urutan prioritas", () => {
    const roles = deriveAvailableRoles({
      isAdmin: false,
      orgUnitIds: ["dept-hcm"],
      competencyStandardIds: ["iso-37001"],
      assignedAssessmentIds: [],
    });
    expect(roles).toEqual(["AUDITOR", "AUDITEE"]);
    expect(resolveActiveRole(roles, "AUDITEE")).toBe("AUDITEE");
    expect(resolveActiveRole(roles, "ADMIN")).toBe("AUDITOR");
  });

  it("akses dashboard pemantauan diizinkan untuk Admin dan Auditor aktif, ditolak untuk Auditee", () => {
    expect(
      canAccessMonitoringDashboard({
        isAdmin: true,
        activeRole: "ADMIN",
        competencyStandardIds: [],
        assignedAssessmentIds: [],
      })
    ).toBe(true);

    expect(
      canAccessMonitoringDashboard({
        isAdmin: false,
        activeRole: "AUDITOR",
        competencyStandardIds: ["iso-37001"],
        assignedAssessmentIds: [],
      })
    ).toBe(true);

    expect(
      canAccessMonitoringDashboard({
        isAdmin: false,
        activeRole: "AUDITEE",
        competencyStandardIds: ["iso-37001"],
        assignedAssessmentIds: ["asm-1"],
      })
    ).toBe(false);

    expect(
      canAccessMonitoringDashboard({
        isAdmin: false,
        activeRole: "AUDITOR",
        competencyStandardIds: [],
        assignedAssessmentIds: [],
      })
    ).toBe(false);
  });

  it("auditor di luar penugasan dapat melihat hasil lintas unit (semua status) tanpa validasi atau unduh evidence", () => {
    const observingAuditor = {
      id: "auditor-2",
      isAdmin: false,
      activeRole: "AUDITOR" as const,
      competencyStandardIds: ["iso-37001"],
      assignedAssessmentIds: ["asm-other"],
      orgUnitIds: [],
      blockedAuditUnitIds: [],
    };

    for (const status of ["DRAFT", "SUBMITTED", "IN_REVIEW", "COMPLETED"] as const) {
      const decision = evaluateAssessmentAccess(observingAuditor, {
        ...baseAssessment,
        status,
      });

      expect(decision.canView).toBe(true);
      expect(decision.canSeeOptionScores).toBe(true);
      expect(decision.canSeeResultSummary).toBe(true);
      expect(decision.canDownloadEvidence).toBe(false);
      expect(decision.canReview).toBe(false);
      expect(decision.canAnswer).toBe(false);
      expect(decision.canSubmit).toBe(false);
      expect(decision.canManageFindingsAsAuditor).toBe(false);
    }

    const assignedDecision = evaluateAssessmentAccess(
      { ...observingAuditor, id: "auditor-1" },
      { ...baseAssessment, status: "SUBMITTED" }
    );
    expect(assignedDecision.canDownloadEvidence).toBe(true);
    expect(assignedDecision.canReview).toBe(true);
  });
});
