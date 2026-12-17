import { z } from "zod";

export const createPeriodSchema = z
  .object({
    name: z.string().trim().min(3, "Nama periode minimal 3 karakter.").max(120),
    year: z.coerce.number().int().min(2020).max(2100),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai YYYY-MM-DD."),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal selesai YYYY-MM-DD."),
    autoCloseOnEndDate: z.boolean().default(false),
    standardIds: z
      .array(z.string().min(1))
      .min(1, "Pilih minimal satu standar ISO untuk periode ini."),
  })
  .refine((data) => data.endDate >= data.startDate, {
    path: ["endDate"],
    message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
  });

export const updatePeriodSchema = z
  .object({
    periodId: z.string().min(1),
    name: z.string().trim().min(3, "Nama periode minimal 3 karakter.").max(120),
    year: z.coerce.number().int().min(2020).max(2100),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai YYYY-MM-DD."),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal selesai YYYY-MM-DD."),
    autoCloseOnEndDate: z.boolean(),
  })
  .refine((data) => data.endDate >= data.startDate, {
    path: ["endDate"],
    message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
  });

export const reopenPeriodSchema = z.object({
  periodId: z.string().min(1),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal selesai YYYY-MM-DD."),
});

export const periodIdSchema = z.object({
  periodId: z.string().min(1),
});

export const assessmentIdSchema = z.object({
  assessmentId: z.string().min(1),
});

export const assignAssessmentSchema = z.object({
  assessmentId: z.string().min(1),
  primaryAuditorId: z.string().trim().optional().nullable(),
  secondaryAuditorId: z.string().trim().optional().nullable(),
  leadAuditeeName: z.string().trim().max(120).optional().nullable(),
  auditDate: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v),
      "Format tanggal audit harus YYYY-MM-DD."
    ),
  auditTimeSlot: z.string().trim().max(60).optional().nullable(),
  location: z.string().trim().max(120).optional().nullable(),
  room: z.string().trim().max(120).optional().nullable(),
});
