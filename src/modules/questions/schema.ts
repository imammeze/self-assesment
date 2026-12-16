import { z } from "zod";

export const questionOptionInputSchema = z.object({
  label: z.string().trim().min(2, "Teks pilihan jawaban wajib diisi.").max(800),
  score: z.coerce.number().min(0, "Nilai opsi minimal 0.").max(1000),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const createQuestionSchema = z.object({
  standardId: z.string().min(1, "Standar ISO wajib dipilih."),
  categoryId: z.string().min(1, "Kategori wajib dipilih."),
  clauseId: z.string().min(1, "Klausul wajib dipilih."),
  text: z.string().trim().min(5, "Teks pertanyaan minimal 5 karakter.").max(2000),
  weight: z.coerce.number().positive("Bobot harus lebih besar dari 0.").max(1000).default(1),
  evidenceGuidance: z.string().trim().max(1000).optional().nullable(),
  allowNa: z.boolean().default(false),
  allUnits: z.boolean().default(true),
  targetOrgUnitIds: z.array(z.string().min(1)).default([]),
  sortOrder: z.coerce.number().int().min(0).default(0),
  options: z
    .array(questionOptionInputSchema)
    .min(2, "Minimal 2 pilihan jawaban diperlukan.")
    .max(10, "Maksimal 10 pilihan jawaban per pertanyaan."),
});

export const updateQuestionSchema = createQuestionSchema.extend({
  id: z.string().min(1),
  status: z.enum(["ACTIVE", "ARCHIVED"]).default("ACTIVE"),
});

export const archiveQuestionSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["ACTIVE", "ARCHIVED"]),
});

export const duplicateQuestionSchema = z.object({
  id: z.string().min(1),
});

export const bulkWeightByCategorySchema = z.object({
  categoryId: z.string().min(1, "Kategori wajib dipilih."),
  weight: z.coerce.number().positive("Bobot harus lebih besar dari 0.").max(1000),
});

export const deleteQuestionSchema = z.object({
  id: z.string().min(1),
});

export const bulkDeleteQuestionsSchema = z.object({
  mode: z.enum(["SELECTED", "UNUSED_BY_FILTER"]),
  ids: z.array(z.string().min(1)).max(500).default([]),
  standardId: z.string().optional(),
  categoryId: z.string().optional(),
  orgUnitId: z.string().optional(),
  status: z.enum(["ACTIVE", "ARCHIVED", "ALL"]).optional(),
  q: z.string().optional(),
});
