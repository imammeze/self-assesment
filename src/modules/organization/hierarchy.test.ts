import { describe, expect, it } from "vitest";
import {
  buildOrgUnitHierarchyRows,
  getOrgUnitDeleteBlockReason,
  resolveOrgUnitPathNames,
} from "./hierarchy";

describe("buildOrgUnitHierarchyRows", () => {
  it("mengurutkan hierarki 3 tingkat serta unit mandiri tanpa induk dengan depth yang tepat", () => {
    const rows = buildOrgUnitHierarchyRows([
      {
        id: "dept-indep",
        parentId: null,
        type: "DEPARTMENT",
        code: "FKAP",
        name: "Fungsi Kepatuhan Anti Penyuapan",
        isAuditable: true,
        isActive: true,
        _count: { auditees: 1, assessments: 1 },
      },
      {
        id: "dept-under-dir",
        parentId: "dir-1",
        type: "DEPARTMENT",
        code: "LRE",
        name: "Legal & Regulatory",
        isAuditable: true,
        isActive: true,
        _count: { auditees: 1, assessments: 0 },
      },
      {
        id: "dept-under-div",
        parentId: "div-1",
        type: "DEPARTMENT",
        code: "PLO",
        name: "Purchasing & Logistics",
        isAuditable: true,
        isActive: true,
        _count: { auditees: 2, assessments: 1 },
      },
      {
        id: "div-1",
        parentId: "dir-1",
        type: "DIVISION",
        code: "HCM",
        name: "Human Capital Management",
        isAuditable: true,
        isActive: true,
        _count: { auditees: 1, assessments: 1 },
      },
      {
        id: "div-indep",
        parentId: null,
        type: "DIVISION",
        code: "FAR",
        name: "Finance & Accounting",
        isAuditable: true,
        isActive: true,
        _count: { auditees: 0, assessments: 0 },
      },
      {
        id: "dir-1",
        parentId: null,
        type: "DIRECTORATE",
        code: "CSD",
        name: "Corporate Services Directorate",
        isAuditable: false,
        isActive: true,
        _count: { auditees: 0, assessments: 0 },
      },
    ]);

    expect(rows.map((r) => `${r.code}:${r.depth}`)).toEqual([
      "CSD:0",
      "HCM:1",
      "PLO:2",
      "LRE:1",
      "FAR:0",
      "FKAP:0",
    ]);
    expect(rows.find((r) => r.code === "FKAP")?.parentCode).toBeNull();
    expect(rows.find((r) => r.code === "LRE")?.parentCode).toBe("CSD");
  });
});

describe("resolveOrgUnitPathNames", () => {
  it("menentukan nama Direktorat dan Divisi secara tepat untuk semua kombinasi induk", () => {
    expect(
      resolveOrgUnitPathNames({
        type: "DEPARTMENT",
        name: "FKAP",
        parent: null,
      })
    ).toEqual({ directorateName: "-", divisionName: "-" });

    expect(
      resolveOrgUnitPathNames({
        type: "DEPARTMENT",
        name: "LRE",
        parent: { type: "DIRECTORATE", name: "Direktorat Utama", parent: null },
      })
    ).toEqual({ directorateName: "Direktorat Utama", divisionName: "-" });

    expect(
      resolveOrgUnitPathNames({
        type: "DEPARTMENT",
        name: "PLO",
        parent: {
          type: "DIVISION",
          name: "Divisi Korporat",
          parent: { type: "DIRECTORATE", name: "Direktorat Utama" },
        },
      })
    ).toEqual({
      directorateName: "Direktorat Utama",
      divisionName: "Divisi Korporat",
    });

    expect(
      resolveOrgUnitPathNames({
        type: "DIVISION",
        name: "Divisi Mandiri",
        parent: null,
      })
    ).toEqual({ directorateName: "-", divisionName: "Divisi Mandiri" });

    expect(
      resolveOrgUnitPathNames({
        type: "DIRECTORATE",
        name: "Top Management",
        parent: null,
      })
    ).toEqual({ directorateName: "Top Management", divisionName: "-" });
  });
});

describe("getOrgUnitDeleteBlockReason", () => {
  it("mengizinkan hapus bila unit belum memiliki relasi dan menolak bila sudah dipakai", () => {
    expect(
      getOrgUnitDeleteBlockReason({
        children: 0,
        assessments: 0,
        auditees: 0,
        questionTargets: 0,
      })
    ).toBeNull();

    expect(
      getOrgUnitDeleteBlockReason({
        children: 1,
        assessments: 0,
        auditees: 0,
        questionTargets: 0,
      })
    ).toMatch(/sub-unit/i);

    expect(
      getOrgUnitDeleteBlockReason({
        children: 0,
        assessments: 1,
        auditees: 0,
        questionTargets: 0,
      })
    ).toMatch(/assessment/i);

    expect(
      getOrgUnitDeleteBlockReason({
        children: 0,
        assessments: 0,
        auditees: 1,
        questionTargets: 0,
      })
    ).toMatch(/auditee/i);

    expect(
      getOrgUnitDeleteBlockReason({
        children: 0,
        assessments: 0,
        auditees: 0,
        questionTargets: 2,
      })
    ).toMatch(/pertanyaan/i);
  });
});
