import { z } from "zod";
import { SUPPORTED_CURRENCIES, parseAmountToCents } from "./money";

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  trimmed(max)
    .optional()
    .transform((value) => (value ? value : null));

export const uuidSchema = z.uuid();
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const roleSchema = z.enum(["owner", "member", "viewer"]);
export const statusSchema = z.enum(["draft", "sent", "paid", "overdue"]);
export const currencySchema = z.enum(SUPPORTED_CURRENCIES);
const isoDate = z.iso.date();

export const loginSchema = z.object({
  email: emailSchema,
  next: z.string().optional(),
});

export const workspaceNameSchema = z.object({
  name: trimmed(80).min(1, "Workspace name is required"),
});

export const clientSchema = z.object({
  name: trimmed(120).min(1, "Name is required"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .optional()
    .transform((value) => value || null)
    .refine((value) => value === null || z.email().safeParse(value).success, "Enter a valid email"),
  company: optionalText(120),
  phone: optionalText(40),
  address: optionalText(500),
});
export type ClientInput = z.infer<typeof clientSchema>;

const percentage = z.coerce.number().min(0, "Must be 0 or more").max(100, "Must be 100 or less");

export const lineItemSchema = z.object({
  description: trimmed(500).min(1, "Description is required"),
  quantity: z.coerce
    .number()
    .positive("Quantity must be positive")
    .max(1_000_000)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, "Use at most 2 decimals"),
  unitPrice: z
    .string()
    .trim()
    .transform((value, ctx) => {
      const cents = parseAmountToCents(value);
      if (cents === null) {
        ctx.addIssue({ code: "custom", message: "Enter an amount like 120.00" });
        return z.NEVER;
      }
      return cents;
    }),
});

export const invoiceSchema = z
  .object({
    clientId: uuidSchema,
    currency: currencySchema,
    issueDate: isoDate,
    dueDate: isoDate,
    notes: optionalText(2000),
    taxRate: percentage,
    discountType: z.enum(["percent", "fixed"]),
    discountValue: z.string().trim().default("0"),
    items: z.array(lineItemSchema).min(1, "Add at least one line item").max(100),
  })
  .superRefine((value, ctx) => {
    if (value.dueDate < value.issueDate) {
      ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Due date can not be before the issue date" });
    }
  })
  .transform((value, ctx) => {
    let discountValue: number;
    if (value.discountType === "percent") {
      discountValue = Number(value.discountValue || "0");
      if (!Number.isFinite(discountValue) || discountValue < 0 || discountValue > 100) {
        ctx.addIssue({ code: "custom", path: ["discountValue"], message: "Percent must be between 0 and 100" });
        return z.NEVER;
      }
    } else {
      const cents = parseAmountToCents(value.discountValue || "0");
      if (cents === null) {
        ctx.addIssue({ code: "custom", path: ["discountValue"], message: "Enter an amount like 50.00" });
        return z.NEVER;
      }
      discountValue = cents;
    }
    return { ...value, discountValue };
  });
export type InvoiceInput = z.infer<typeof invoiceSchema>;

export const workspaceSettingsSchema = z.object({
  name: trimmed(80).min(1, "Name is required"),
  businessEmail: z
    .string()
    .trim()
    .max(254)
    .optional()
    .transform((value) => value || null)
    .refine((value) => value === null || z.email().safeParse(value).success, "Enter a valid email"),
  address: optionalText(500),
  taxId: optionalText(64),
  bankDetails: optionalText(1000),
  defaultCurrency: currencySchema,
  defaultTaxRate: percentage,
  invoicePrefix: z.string().trim().regex(/^[A-Za-z0-9_-]{0,12}$/, "Letters, numbers, - and _ only (max 12)"),
});

export const inviteSchema = z.object({
  email: emailSchema,
  role: roleSchema,
});

export const aiDescribeSchema = z.object({
  workspaceId: uuidSchema,
  item: z.string().trim().min(2, "Give the line item a short name first").max(200),
  context: z.string().trim().max(300).optional(),
});

export const attachmentRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(["application/pdf", "image/png", "image/jpeg", "image/webp"]),
  size: z.number().int().positive().max(10 * 1024 * 1024, "Files must be 10 MB or smaller"),
});

// Flatten zod issues to { field: message } for forms.
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!(key in result)) result[key] = issue.message;
  }
  return result;
}
