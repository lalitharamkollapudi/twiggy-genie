import { z } from "zod";
import { DIET_TYPES, type DietType } from "@/lib/utils";

const ACCEPTED_DIETS = [...DIET_TYPES, "nonveg"] as const;

export const dietInputSchema = z
  .enum(ACCEPTED_DIETS)
  .transform((value): DietType => (value === "nonveg" ? "non-veg" : value));

export const signupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  diet: dietInputSchema.optional().default("veg"),
  allergens: z.array(z.string().trim().min(1)).optional().default([]),
  maxBudgetRupees: z.number().min(50).max(50000).optional().default(600),
  deliveryAddress: z.string().trim().max(300).optional().default(""),
  city: z.string().trim().max(80).optional().default("Bengaluru"),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  diet: dietInputSchema.optional(),
  allergens: z.array(z.string().trim().min(1)).optional(),
  maxBudgetRupees: z.number().min(50).max(50000).optional(),
  spicePreference: z.enum(["mild", "medium", "spicy"]).optional(),
  deliveryAddress: z.string().trim().max(300).optional(),
  city: z.string().trim().min(1).max(80).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createApiTokenSchema = z.object({
  name: z.string().trim().min(1, "Token name is required").max(60).optional().default("MCP Token"),
});

export const addCartItemSchema = z.object({
  menuItemId: z.string().uuid("menuItemId must be a valid UUID"),
  quantity: z.number().int().min(1).max(20).default(1),
  notes: z.string().trim().max(200).optional(),
  replaceRestaurant: z.boolean().optional().default(false),
});

export const updateCartItemSchema = z.object({
  menuItemId: z.string().uuid("menuItemId must be a valid UUID"),
  quantity: z.number().int().min(0).max(20),
});

export const checkoutPreviewSchema = z.object({
  deliveryAddress: z.string().trim().max(300).optional(),
  instructions: z.string().trim().max(300).optional(),
});

export const updateCartLimitsSchema = z.object({
  diet: dietInputSchema.nullable().optional(),
  allergens: z.array(z.string().trim().min(1)).optional(),
  maxBudgetRupees: z.number().positive().max(50000).nullable().optional(),
  spice: z.enum(["mild", "medium", "spicy"]).nullable().optional(),
  maxEtaMinutes: z.number().int().positive().max(240).nullable().optional(),
});

export const placeOrderSchema = z
  .object({
    confirmed: z.literal(true, {
      message: "You must explicitly confirm (confirmed: true) before placing an order.",
    }),
    confirmationId: z.string().uuid("confirmationId must be a valid UUID").optional(),
    confirmationToken: z.string().min(10, "A valid confirmationId/confirmationToken is required.").optional(),
    deliveryAddress: z.string().trim().min(5, "Delivery address is required").max(300).optional(),
    instructions: z.string().trim().max(300).optional(),
  })
  .refine((data) => Boolean(data.confirmationId || data.confirmationToken), {
    message: "A confirmationId (or confirmationToken) from previewOrder is required.",
    path: ["confirmationId"],
  });

export const evalTokenProfileSchema = z.object({
  diet: dietInputSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1)).default([]),
  city: z.string().trim().min(1, "city is required").max(80),
  budget: z.number().positive("budget must be a positive INR amount").max(50000),
});

export const evalTokenSchema = evalTokenProfileSchema;
