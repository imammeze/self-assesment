import { z } from "zod";

export const updateMitigationSchema = z.object({
  findingId: z.string().min(1),
  mitigationPlan: z
    .string()
    .trim()
    .min(5, "Rencana mitigasi minimal 5 karakter.")
    .max(3000),
  picName: z.string().trim().min(2, "Nama PIC perbaikan wajib diisi.").max(120),
  progressNote: z.string().trim().max(1500).optional(),
  submitForVerification: z.boolean().default(false),
});

export const verifyFindingSchema = z.object({
  findingId: z.string().min(1),
  decision: z.enum(["CLOSE", "REOPEN"]),
  verificationNote: z.string().trim().max(1500).optional(),
});
