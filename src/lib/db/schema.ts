import {
  pgTable,
  text,
  integer,
  boolean,
  doublePrecision,
  timestamp,
  jsonb,
  uuid,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import type { DietType, OrderStatus } from "@/lib/utils";

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").$type<"user" | "eval">().notNull().default("user"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("users_email_idx").on(table.email)],
);

export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  diet: text("diet").$type<DietType>().notNull().default("veg"),
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  maxBudgetPaise: integer("max_budget_paise").notNull().default(60000), // ₹600 default cap
  spicePreference: text("spice_preference").$type<"mild" | "medium" | "spicy">().notNull().default("medium"),
  deliveryAddress: text("delivery_address").notNull().default(""),
  city: text("city").notNull().default("Bengaluru"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  notes: text("notes").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull().default("MCP Token"),
    tokenHash: text("token_hash").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("api_tokens_hash_idx").on(table.tokenHash),
    index("api_tokens_user_idx").on(table.userId),
  ],
);

export const restaurants = pgTable(
  "restaurants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    cuisines: jsonb("cuisines").$type<string[]>().notNull().default([]),
    area: text("area").notNull(),
    city: text("city").notNull().default("Bengaluru"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    rating: doublePrecision("rating").notNull().default(4.2),
    distanceKm: doublePrecision("distance_km").notNull().default(2.5),
    avgPrepMinutes: integer("avg_prep_minutes").notNull().default(20),
    deliveryFeePaise: integer("delivery_fee_paise").notNull().default(3500), // ₹35
    isVegOnly: boolean("is_veg_only").notNull().default(false),
    isOpen: boolean("is_open").notNull().default(true),
    kitchenLoad: doublePrecision("kitchen_load").notNull().default(1.0), // 0.8 - 1.6 multiplier
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("restaurants_slug_idx").on(table.slug),
    index("restaurants_area_idx").on(table.area),
  ],
);

export const menuItems = pgTable(
  "menu_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("Mains"),
    pricePaise: integer("price_paise").notNull(),
    diet: text("diet").$type<DietType>().notNull().default("veg"),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    ingredients: jsonb("ingredients").$type<string[]>().notNull().default([]),
    spiceLevel: text("spice_level").$type<"mild" | "medium" | "spicy">().notNull().default("medium"),
    calories: integer("calories"),
    isAvailable: boolean("is_available").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("menu_items_restaurant_slug_idx").on(table.restaurantId, table.slug),
    index("menu_items_restaurant_idx").on(table.restaurantId),
    index("menu_items_diet_idx").on(table.diet),
  ],
);

export const carts = pgTable(
  "carts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "set null" }),
    deliveryAddress: text("delivery_address").notNull().default(""),
    instructions: text("instructions").notNull().default(""),
    limitDiet: text("limit_diet").$type<DietType>(),
    limitMaxBudgetPaise: integer("limit_max_budget_paise"),
    limitAllergens: jsonb("limit_allergens").$type<string[]>().notNull().default([]),
    limitSpice: text("limit_spice").$type<"mild" | "medium" | "spicy">(),
    limitMaxEtaMinutes: integer("limit_max_eta_minutes"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("carts_user_idx").on(table.userId)],
);

export const confirmations = pgTable(
  "confirmations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    cartFingerprint: text("cart_fingerprint").notNull(),
    totalPaise: integer("total_paise").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("confirmations_user_idx").on(table.userId)],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    menuItemId: uuid("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("cart_items_cart_menu_idx").on(table.cartId, table.menuItemId)],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderNumber: text("order_number").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    status: text("status").$type<OrderStatus>().notNull().default("placed"),
    subtotalPaise: integer("subtotal_paise").notNull(),
    taxPaise: integer("tax_paise").notNull(),
    deliveryFeePaise: integer("delivery_fee_paise").notNull(),
    totalPaise: integer("total_paise").notNull(),
    estimatedMinutes: integer("estimated_minutes").notNull(),
    estimatedDeliveryAt: timestamp("estimated_delivery_at", { withTimezone: true }).notNull(),
    deliveryAddress: text("delivery_address").notNull(),
    instructions: text("instructions").notNull().default(""),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }).defaultNow().notNull(),
    guardrailSnapshot: jsonb("guardrail_snapshot").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("orders_number_idx").on(table.orderNumber),
    index("orders_user_idx").on(table.userId),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    menuItemId: uuid("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "restrict" }),
    nameSnapshot: text("name_snapshot").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    quantity: integer("quantity").notNull(),
    dietSnapshot: text("diet_snapshot").$type<DietType>().notNull(),
    allergensSnapshot: jsonb("allergens_snapshot").$type<string[]>().notNull().default([]),
    notes: text("notes").notNull().default(""),
  },
  (table) => [index("order_items_order_idx").on(table.orderId)],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: text("status").$type<OrderStatus>().notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("order_events_order_idx").on(table.orderId)],
);
