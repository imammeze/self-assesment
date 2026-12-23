import { z } from "zod";

export const createUserSchema = z.object({
  name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120),
  email: z
    .string()
    .trim()
    .email("Format email tidak valid.")
    .transform((v) => v.toLowerCase()),
  isAdmin: z.boolean().default(false),
  orgUnitIds: z.array(z.string().min(1)).default([]),
  competencyStandardIds: z.array(z.string().min(1)).default([]),
  initialPassword: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || val.length >= 8,
      "Kata sandi awal minimal 8 karakter bila diisi manual."
    ),
});

export const updateUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120),
  isAdmin: z.boolean(),
  orgUnitIds: z.array(z.string().min(1)),
  competencyStandardIds: z.array(z.string().min(1)),
});

export const toggleUserActiveSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean(),
});

export const issueResetLinkSchema = z.object({
  id: z.string().min(1),
});

export const deleteUserSchema = z.object({
  id: z.string().min(1),
});
