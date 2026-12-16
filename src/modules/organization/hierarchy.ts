import type { OrgUnitTypeKey } from "@/lib/labels";

export interface RawOrgUnitNode {
  id: string;
  parentId: string | null;
  type: OrgUnitTypeKey;
  code: string;
  name: string;
  isAuditable: boolean;
  isActive: boolean;
  _count: {
    auditees: number;
    assessments: number;
    children?: number;
    questionTargets?: number;
  };
}

export interface OrgUnitHierarchyRow {
  id: string;
  parentId: string | null;
  parentCode: string | null;
  parentName: string | null;
  type: OrgUnitTypeKey;
  code: string;
  name: string;
  isAuditable: boolean;
  isActive: boolean;
  auditeesCount: number;
  assessmentsCount: number;
  childrenCount: number;
  questionTargetsCount: number;
  depth: number;
}

const TYPE_SORT_ORDER: Record<OrgUnitTypeKey, number> = {
  DIRECTORATE: 0,
  DIVISION: 1,
  DEPARTMENT: 2,
};

function compareNodes(a: RawOrgUnitNode, b: RawOrgUnitNode): number {
  if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
  const typeDiff = TYPE_SORT_ORDER[a.type] - TYPE_SORT_ORDER[b.type];
  if (typeDiff !== 0) return typeDiff;
  return a.code.localeCompare(b.code);
}

export function buildOrgUnitHierarchyRows(
  nodes: readonly RawOrgUnitNode[]
): OrgUnitHierarchyRow[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const childrenByParent = new Map<string | null, RawOrgUnitNode[]>();

  for (const node of nodes) {
    const parentExists = node.parentId !== null && byId.has(node.parentId);
    const key = parentExists ? node.parentId : null;
    const list = childrenByParent.get(key) ?? [];
    list.push(node);
    childrenByParent.set(key, list);
  }

  for (const list of childrenByParent.values()) {
    list.sort(compareNodes);
  }

  const rows: OrgUnitHierarchyRow[] = [];
  const visited = new Set<string>();

  function visit(node: RawOrgUnitNode, depth: number) {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const parent = node.parentId ? byId.get(node.parentId) ?? null : null;
    const directChildren = childrenByParent.get(node.id) ?? [];

    rows.push({
      id: node.id,
      parentId: parent ? parent.id : null,
      parentCode: parent ? parent.code : null,
      parentName: parent ? parent.name : null,
      type: node.type,
      code: node.code,
      name: node.name,
      isAuditable: node.isAuditable,
      isActive: node.isActive,
      auditeesCount: node._count.auditees,
      assessmentsCount: node._count.assessments,
      childrenCount: node._count.children ?? directChildren.length,
      questionTargetsCount: node._count.questionTargets ?? 0,
      depth,
    });

    for (const child of directChildren) {
      visit(child, depth + 1);
    }
  }

  for (const root of childrenByParent.get(null) ?? []) {
    visit(root, 0);
  }

  return rows;
}

export function getOrgUnitDeleteBlockReason(counts: {
  children: number;
  assessments: number;
  auditees: number;
  questionTargets: number;
}): string | null {
  if (counts.children > 0) {
    return "Unit tidak dapat dihapus karena masih memiliki sub-unit. Pindahkan atau hapus sub-unit terlebih dahulu.";
  }
  if (counts.assessments > 0) {
    return "Unit tidak dapat dihapus karena sudah memiliki data assessment. Gunakan Nonaktifkan sebagai gantinya.";
  }
  if (counts.auditees > 0) {
    return "Unit tidak dapat dihapus karena masih terhubung dengan akun Auditee. Lepas penugasan akun atau gunakan Nonaktifkan.";
  }
  if (counts.questionTargets > 0) {
    return "Unit tidak dapat dihapus karena masih menjadi target pertanyaan di Bank Pertanyaan. Ubah target pertanyaan atau gunakan Nonaktifkan.";
  }
  return null;
}

export function resolveOrgUnitPathNames(orgUnit: {
  type: OrgUnitTypeKey;
  name: string;
  parent?: {
    type: OrgUnitTypeKey;
    name: string;
    parent?: { type: OrgUnitTypeKey; name: string } | null;
  } | null;
}): { directorateName: string; divisionName: string } {
  if (orgUnit.type === "DIRECTORATE") {
    return { directorateName: orgUnit.name, divisionName: "-" };
  }

  if (orgUnit.type === "DIVISION") {
    return {
      directorateName:
        orgUnit.parent?.type === "DIRECTORATE" ? orgUnit.parent.name : "-",
      divisionName: orgUnit.name,
    };
  }

  if (orgUnit.parent?.type === "DIRECTORATE") {
    return {
      directorateName: orgUnit.parent.name,
      divisionName: "-",
    };
  }

  if (orgUnit.parent?.type === "DIVISION") {
    return {
      directorateName:
        orgUnit.parent.parent?.type === "DIRECTORATE"
          ? orgUnit.parent.parent.name
          : "-",
      divisionName: orgUnit.parent.name,
    };
  }

  return { directorateName: "-", divisionName: "-" };
}
