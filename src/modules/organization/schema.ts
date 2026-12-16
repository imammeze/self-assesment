import { z } from "zod";

const orgUnitFieldsSchema = z.object({
  type: z.enum(["DIRECTORATE", "DIVISION", "DEPARTMENT"]),
  parentId: z.string().trim().optional().nullable(),
  code: z
    .string()
    .trim()
    .min(2, "Kode unit minimal 2 karakter.")
    .max(20)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Nama unit wajib diisi.").max(140),
  isAuditable: z.boolean().default(false),
});

export const createOrgUnitSchema = orgUnitFieldsSchema;

export const updateOrgUnitSchema = orgUnitFieldsSchema.extend({
  id: z.string().min(1),
});

export const deleteOrgUnitSchema = z.object({
  id: z.string().min(1),
});

export const toggleOrgUnitFlagSchema = z.object({
  id: z.string().min(1),
  value: z.boolean(),
});
