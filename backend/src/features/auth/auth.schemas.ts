import { z } from "zod";

const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters");

export const registerTenantSchema = z.object({
  companyName: z.string().trim().min(2, "Company name is too short").max(100),
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

export type RegisterTenantInput = z.infer<typeof registerTenantSchema>;
