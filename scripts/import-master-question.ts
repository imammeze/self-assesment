import fs from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  parseQuestionWorkbook,
  resolveImportTargetUnits,
} from "../src/modules/questions/excel-import";

async function main() {
  const fileArg = process.argv[2];
  const standardCode = (process.argv[3] ?? "ISO-37001").toUpperCase();
  const commitFlag = process.argv.includes("--commit");

  if (!fileArg) {
    console.error(
      "Pemakaian: pnpm import:questions <path-berkas.xlsx> [KODE-ISO] [--commit]"
    );
    process.exit(1);
  }

  const resolvedPath = path.resolve(fileArg);
  const fileBuffer = await fs.readFile(resolvedPath);
  const preview = await parseQuestionWorkbook(fileBuffer);

  console.warn(
    `Lembar: ${preview.sheetName} | Total baris pertanyaan: ${preview.totalQuestionRows} | Valid: ${preview.validRows.length} | Bermasalah: ${preview.issues.length}`
  );

  for (const issue of preview.issues) {
    console.warn(
      `  [Baris ${issue.rowNumber}] ${issue.reasons.join(" ")} (${issue.questionPreview})`
    );
  }

  if (!commitFlag) {
    console.warn(
      "Mode pratinjau saja. Tambahkan --commit untuk menulis ke basis data."
    );
    return;
  }

  const prisma = new PrismaClient();
  try {
    const standard = await prisma.isoStandard.findUnique({
      where: { code: standardCode },
    });
    if (!standard) {
      throw new Error(`Standar ${standardCode} tidak ditemukan di basis data.`);
    }

    const units = await prisma.orgUnit.findMany({
      where: { isAuditable: true },
      select: { id: true, code: true },
    });
    const unitByCode = new Map(units.map((u) => [u.code.toUpperCase(), u.id]));

    let imported = 0;
    await prisma.$transaction(async (tx) => {
      const existingCats = await tx.category.findMany({
        where: { standardId: standard.id },
      });
      const catByName = new Map(
        existingCats.map((c) => [c.name.trim().toLowerCase(), c.id])
      );
      let catOrder = existingCats.length + 1;

      const existingClauses = await tx.clause.findMany({
        where: { standardId: standard.id },
      });
      const clauseByCode = new Map(
        existingClauses.map((c) => [c.code.trim().toUpperCase(), c.id])
      );
      let clauseOrder = existingClauses.length + 1;

      for (const row of preview.validRows) {
        const catKey = row.categoryName.toLowerCase();
        let categoryId = catByName.get(catKey);
        if (!categoryId) {
          const createdCat = await tx.category.create({
            data: {
              standardId: standard.id,
              code: `CAT-${catOrder}`,
              name: row.categoryName,
              sortOrder: catOrder,
            },
          });
          categoryId = createdCat.id;
          catByName.set(catKey, categoryId);
          catOrder += 1;
        }

        const clauseKey = row.clauseCode.toUpperCase();
        let clauseId = clauseByCode.get(clauseKey);
        if (!clauseId) {
          const createdClause = await tx.clause.create({
            data: {
              standardId: standard.id,
              categoryId,
              code: row.clauseCode,
              title: row.clauseTitle,
              sortOrder: clauseOrder,
            },
          });
          clauseId = createdClause.id;
          clauseByCode.set(clauseKey, clauseId);
          clauseOrder += 1;
        }

        const targetResolution = resolveImportTargetUnits(row, unitByCode);
        const matchedUnitIds = targetResolution.matchedUnitIds;
        const allUnits = targetResolution.allUnits;

        await tx.question.create({
          data: {
            standardId: standard.id,
            categoryId,
            clauseId,
            text: row.questionText,
            weight: row.weight,
            evidenceGuidance: row.evidenceGuidance,
            allowNa: row.allowNa,
            allUnits,
            sortOrder: imported + 1,
            options: {
              create: row.options.map((o) => ({
                label: o.label,
                score: o.score,
                sortOrder: o.sortOrder,
              })),
            },
            targets:
              !allUnits && matchedUnitIds.length > 0
                ? {
                    create: matchedUnitIds.map((orgUnitId) => ({
                      orgUnitId,
                    })),
                  }
                : undefined,
          },
        });
        imported += 1;
      }
    });

    console.warn(`Berhasil mengimpor ${imported} pertanyaan ke ${standardCode}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
