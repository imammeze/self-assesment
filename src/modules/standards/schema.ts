import { z } from "zod";

export const createStandardSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode standar minimal 2 karakter.")
    .max(30, "Kode standar maksimal 30 karakter.")
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(3, "Nama standar minimal 3 karakter.").max(120),
  version: z.string().trim().min(2, "Versi wajib diisi.").max(30),
  description: z.string().trim().max(500).optional(),
});

export const updateStandardSchema = createStandardSchema.extend({
  id: z.string().min(1),
  isActive: z.boolean(),
});

export const createCategorySchema = z.object({
  standardId: z.string().min(1, "Standar ISO wajib dipilih."),
  code: z.string().trim().min(1, "Kode kategori wajib diisi.").max(30),
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter.").max(160),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export const updateCategorySchema = createCategorySchema.extend({
  id: z.string().min(1),
  status: z.enum(["ACTIVE", "ARCHIVED"]),
});

export const createClauseSchema = z.object({
  standardId: z.string().min(1, "Standar ISO wajib dipilih."),
  categoryId: z.string().min(1, "Kategori wajib dipilih."),
  parentId: z.string().trim().optional().nullable(),
  code: z.string().trim().min(1, "Nomor klausul wajib diisi.").max(40),
  title: z.string().trim().min(2, "Judul klausul minimal 2 karakter.").max(240),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export const updateClauseSchema = createClauseSchema.extend({
  id: z.string().min(1),
  status: z.enum(["ACTIVE", "ARCHIVED"]),
});

export const updateFindingStatusConfigSchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(2, "Label status wajib diisi.").max(60),
  point: z.coerce.number().int().min(1, "Poin minimal 1.").max(100),
  definition: z.string().trim().min(5, "Definisi kriteria wajib diisi.").max(1000),
  requiredAction: z
    .string()
    .trim()
    .min(5, "Tindakan yang diperlukan wajib diisi.")
    .max(1000),
  requiresNca: z.boolean(),
  requiresReAudit: z.boolean(),
});

export const updateAppSettingSchema = z.object({
  key: z.string().trim().min(1),
  value: z.string().trim().min(1, "Nilai pengaturan wajib diisi.").max(200),
});

export const deleteStandardEntitySchema = z.object({
  id: z.string().min(1, "ID tidak valid."),
});

export const bulkDeleteClausesSchema = z.object({
  ids: z
    .array(z.string().min(1))
    .min(1, "Pilih minimal satu klausul untuk dihapus.")
    .max(500, "Maksimal 500 klausul dapat dihapus sekaligus."),
});
