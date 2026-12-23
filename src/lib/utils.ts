import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function cleanEnvValue(value: string | undefined): string {
  if (!value) return "";
  return value.trim().replace(/^["']+|["']+$/g, "").trim();
}

export function formatINR(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export const DIET_TYPES = ["veg", "vegan", "jain", "eggetarian", "non-veg"] as const;
export type DietType = (typeof DIET_TYPES)[number];

export const ORDER_STATUSES = [
  "placed",
  "confirmed",
  "preparing",
  "out_for_delivery",
  "delivered",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const COMMON_ALLERGENS = [
  "peanuts",
  "tree_nuts",
  "dairy",
  "gluten",
  "soy",
  "sesame",
  "eggs",
  "shellfish",
  "fish",
  "mustard",
] as const;
export type CommonAllergen = (typeof COMMON_ALLERGENS)[number];
