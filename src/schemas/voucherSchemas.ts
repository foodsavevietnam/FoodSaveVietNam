import { z } from "zod";

export const voucherBodySchema = z.object({
  code: z.string().trim().regex(/^[A-Za-z0-9_-]{3,30}$/, "Mã chỉ gồm chữ, số, - và _ (3-30 ký tự)"),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional(),
  percent_off: z.number().int().min(1).max(100).optional(),
  fixed_discount_cents: z.number().int().min(1000).max(100_000_000).optional(),
  min_order_cents: z.number().int().min(0).max(100_000_000).optional(),
  starts_at: z.string().datetime({ offset: true }),
  expires_at: z.string().datetime({ offset: true }),
  max_redemptions: z.number().int().min(1).max(1_000_000).optional()
}).strict();

export type VoucherBody = z.infer<typeof voucherBodySchema>;
