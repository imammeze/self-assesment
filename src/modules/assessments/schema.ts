import { z } from "zod";

const findingStatusCodeEnum = z.enum([
  "COMPLIANCE",
  "OFI",
  "MINOR_NC",
  "MAJOR_NC",
  "NOT_COMPLIANCE",
]);

export const saveAnswerSchema = z
  .object({
    assessmentQuestionId: z.string().min(1),
    selfOptionId: z.string().min(1).nullable().optional(),
    selfFindingStatusCode: findingStatusCodeEnum.nullable().optional(),
    selfMitigationPlan: z.string().trim().max(2000).nullable().optional(),
    selfNcaDate: z
      .string()
      .trim()
      .nullable()
      .optional()
      .refine(
        (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v),
        "Format Date NCA YYYY-MM-DD."
      ),
    selfDueDate: z
      .string()
      .trim()
      .nullable()
      .optional()
      .refine(
        (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v),
        "Format Due Date YYYY-MM-DD."
      ),
    currentCondition: z.string().max(4000).nullable().optional(),
    isNa: z.boolean().default(false),
    naReason: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (data) =>
      !data.selfNcaDate ||
      !data.selfDueDate ||
      data.selfDueDate >= data.selfNcaDate,
    {
      path: ["selfDueDate"],
      message: "Due Date tidak boleh lebih awal dari Date NCA.",
    }
  );

export const submitAssessmentSchema = z.object({
  assessmentId: z.string().min(1),
});

export const reviewAnswerSchema = z.object({
  assessmentQuestionId: z.string().min(1),
  reviewDecision: z.enum(["APPROVED", "SCORE_CHANGED", "REVISION_REQUESTED"]),
  validatedOptionId: z.string().min(1).nullable().optional(),
  reviewNote: z.string().trim().max(2000).nullable().optional(),
  naApproved: z.boolean().nullable().optional(),
  // Status temuan ditetapkan manual oleh auditor (PRD K7)
  findingStatusCode: z
    .enum(["COMPLIANCE", "OFI", "MINOR_NC", "MAJOR_NC", "NOT_COMPLIANCE"])
    .nullable()
    .optional(),
  findingDescription: z.string().trim().max(2000).nullable().optional(),
  ncaDate: z
    .string()
    .trim()
    .nullable()
    .optional()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Format Tanggal NCA YYYY-MM-DD."),
  dueDate: z
    .string()
    .trim()
    .nullable()
    .optional()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Format Tenggat YYYY-MM-DD."),
});

export const assessmentDecisionSchema = z.object({
  assessmentId: z.string().min(1),
  note: z.string().trim().max(1000).optional(),
});
