import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import { verifyApiToken } from "@/lib/auth/api-token";
import { verifySessionToken } from "@/lib/auth/session";
import type { GuardrailResult } from "@/lib/guardrails";
import {
  addItemToCart,
  cancelOrder,
  getCart,
  getMenu,
  getUserProfile,
  listUserOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  setCartLimits,
  trackOrder,
  updateCartItemQuantity,
  type RestaurantSearchResult,
  type SafeMenuItemResult,
} from "@/lib/services";
import { DIET_TYPES, formatINR, rupeesToPaise } from "@/lib/utils";

const ERROR_CODES = [
  "ALLERGEN_BLOCKED",
  "DIET_BLOCKED",
  "RESTAURANT_CLOSED",
  "BUDGET_EXCEEDED",
  "CONFIRMATION_INVALID",
  "ETA_EXCEEDED",
  "ITEM_UNAVAILABLE",
  "CROSS_RESTAURANT",
  "EMPTY_CART",
  "NOT_FOUND",
  "CANCEL_NOT_ALLOWED",
  "UNAUTHORIZED",
  "VALIDATION_ERROR",
] as const;

type McpErrorCode = (typeof ERROR_CODES)[number];

const errorSchema = z.object({
  code: z.enum(ERROR_CODES),
  message: z.string(),
  nextStep: z.string(),
});

const safetySchema = z.object({
  ok: z.boolean(),
  violations: z.array(
    z.object({
      category: z.string(),
      reason: z.string(),
    }),
  ),
  warnings: z.array(
    z.object({
      category: z.string(),
      message: z.string(),
    }),
  ),
});

const dishSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  name: z.string(),
  category: z.string(),
  priceRupees: z.number(),
  pricePaise: z.number(),
  diet: z.enum(DIET_TYPES),
  allergens: z.array(z.string()),
  spiceLevel: z.enum(["mild", "medium", "spicy"]),
  isAvailable: z.boolean(),
  safety: safetySchema,
});

// Intentionally omits free-text restaurant `description` per Phase 4 spec.
const restaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  cuisines: z.array(z.string()),
  area: z.string(),
  city: z.string(),
  rating: z.number(),
  distanceKm: z.number(),
  prepMinutes: z.number(),
  travelMinutes: z.number(),
  estimatedMinutes: z.number(),
  deliveryFeeRupees: z.number(),
  deliveryFeePaise: z.number(),
  isVegOnly: z.boolean(),
  isOpen: z.boolean(),
  matchingDishes: z.array(dishSchema),
});

const cartSchema = z.object({
  cartId: z.string(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      area: z.string(),
      estimatedMinutes: z.number(),
      isOpen: z.boolean(),
    })
    .nullable(),
  items: z.array(
    z.object({
      menuItemId: z.string(),
      name: z.string(),
      diet: z.enum(DIET_TYPES),
      allergens: z.array(z.string()),
      quantity: z.number(),
      unitPricePaise: z.number(),
      lineTotalPaise: z.number(),
      notes: z.string(),
    }),
  ),
  subtotalPaise: z.number(),
  taxPaise: z.number(),
  deliveryFeePaise: z.number(),
  totalPaise: z.number(),
  totalINR: z.string(),
  budgetCapPaise: z.number(),
  budgetCapINR: z.string(),
  deliveryAddress: z.string(),
  guardrails: safetySchema,
});

const orderSummarySchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  restaurantName: z.string(),
  status: z.string(),
  canCancel: z.boolean(),
  totalPaise: z.number(),
  totalINR: z.string(),
  estimatedMinutes: z.number(),
  estimatedDeliveryAt: z.string(),
  deliveryAddress: z.string(),
  items: z.array(
    z.object({
      name: z.string(),
      quantity: z.number(),
      unitPricePaise: z.number(),
      diet: z.enum(DIET_TYPES),
      allergens: z.array(z.string()),
    }),
  ),
});

function toSafety(g: GuardrailResult) {
  return {
    ok: g.ok,
    violations: g.violations.map((v) => ({ category: v.category, reason: v.reason })),
    warnings: g.warnings.map((w) => ({ category: w.category, message: w.message })),
  };
}

function sanitizeDish(item: SafeMenuItemResult) {
  return {
    id: item.id,
    restaurantId: item.restaurantId,
    restaurantName: item.restaurantName,
    name: item.name,
    category: item.category,
    priceRupees: item.pricePaise / 100,
    pricePaise: item.pricePaise,
    diet: item.diet,
    allergens: item.allergens,
    spiceLevel: item.spiceLevel,
    isAvailable: item.isAvailable,
    safety: toSafety(item.safety),
  };
}

function sanitizeRestaurant(r: RestaurantSearchResult) {
  // Never include r.description (free-text restaurant description)
  return {
    id: r.id,
    name: r.name,
    cuisines: r.cuisines,
    area: r.area,
    city: r.city,
    rating: r.rating,
    distanceKm: r.distanceKm,
    prepMinutes: r.prepMinutes,
    travelMinutes: r.travelMinutes,
    estimatedMinutes: r.estimatedMinutes,
    deliveryFeeRupees: r.deliveryFeePaise / 100,
    deliveryFeePaise: r.deliveryFeePaise,
    isVegOnly: r.isVegOnly,
    isOpen: r.isOpen,
    matchingDishes: r.matchingItems.map(sanitizeDish),
  };
}

function serializeCart(cart: Awaited<ReturnType<typeof getCart>>) {
  return {
    cartId: cart.cartId,
    restaurant: cart.restaurant
      ? {
          id: cart.restaurant.id,
          name: cart.restaurant.name,
          area: cart.restaurant.area,
          estimatedMinutes: cart.restaurant.estimatedMinutes,
          isOpen: cart.restaurant.isOpen,
        }
      : null,
    items: cart.items.map((i) => ({
      menuItemId: i.menuItemId,
      name: i.name,
      diet: i.diet,
      allergens: i.allergens,
      quantity: i.quantity,
      unitPricePaise: i.unitPricePaise,
      lineTotalPaise: i.lineTotalPaise,
      notes: i.notes,
    })),
    subtotalPaise: cart.pricing.subtotalPaise,
    taxPaise: cart.pricing.taxPaise,
    deliveryFeePaise: cart.pricing.deliveryFeePaise,
    totalPaise: cart.pricing.totalPaise,
    totalINR: formatINR(cart.pricing.totalPaise),
    budgetCapPaise: cart.budgetCapPaise,
    budgetCapINR: formatINR(cart.budgetCapPaise),
    deliveryAddress: cart.deliveryAddress,
    guardrails: toSafety(cart.guardrails),
  };
}

function okResult<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

function errResult(code: McpErrorCode, message: string, nextStep: string) {
  const payload = { ok: false, error: { code, message, nextStep } };
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

function mapGuardrailError(guardrails: GuardrailResult | undefined, fallbackMessage: string) {
  const first = guardrails?.violations[0];
  if (first?.category === "allergen") {
    return errResult(
      "ALLERGEN_BLOCKED",
      first.reason,
      "Do not add this dish. Call search_restaurants with onlySafe=true to suggest an allergen-safe alternative.",
    );
  }
  if (first?.category === "diet") {
    return errResult(
      "DIET_BLOCKED",
      first.reason,
      "Do not add this dish. Call search_restaurants with onlySafe=true to find dishes matching the user's diet.",
    );
  }
  if (first?.category === "budget") {
    return errResult(
      "BUDGET_EXCEEDED",
      first.reason,
      "Reduce quantities or swap for lower-priced dishes using update_cart_item or search_restaurants, then call preview_order again.",
    );
  }
  if (first?.reason.toLowerCase().includes("closed")) {
    return errResult(
      "RESTAURANT_CLOSED",
      first.reason,
      "Choose an open restaurant using search_restaurants.",
    );
  }
  if (first?.reason.toLowerCase().includes("eta")) {
    return errResult(
      "ETA_EXCEEDED",
      first.reason,
      "Choose a closer restaurant with a lower estimatedMinutes via search_restaurants(maxEtaMinutes=...).",
    );
  }
  if (first?.category === "availability") {
    return errResult(
      "ITEM_UNAVAILABLE",
      first.reason,
      "Pick an available dish from get_menu or search_restaurants.",
    );
  }
  if (fallbackMessage.toLowerCase().includes("another restaurant")) {
    return errResult(
      "CROSS_RESTAURANT",
      fallbackMessage,
      "Ask the user if they want to switch restaurants. Only if they agree, call add_to_cart with replaceRestaurant=true.",
    );
  }
  if (fallbackMessage.toLowerCase().includes("not found")) {
    return errResult(
      "NOT_FOUND",
      fallbackMessage,
      "Call search_restaurants or get_menu to obtain a valid UUID.",
    );
  }
  return errResult(
    "VALIDATION_ERROR",
    fallbackMessage,
    "Check the cart with view_cart and fix the invalid parameter before retrying.",
  );
}

function getAuthenticatedUserId(extra: unknown): string | null {
  const ctx = extra as { http?: { authInfo?: { extra?: Record<string, unknown> } } } | undefined;
  const userId = ctx?.http?.authInfo?.extra?.userId;
  return typeof userId === "string" && userId.length > 0 ? userId : null;
}

const mcpHandler = createMcpHandler(
  (server) => {
    server.registerTool(
      "get_user_safety_profile",
      {
        title: "Get User Safety Profile",
        description:
          "Read the authenticated user's dietary rule, blocked allergens, INR budget cap, city, and resolved coordinates. Call this first if you do not yet know the user's restrictions. User identity comes only from the Bearer token.",
        inputSchema: {},
        outputSchema: {
          ok: z.boolean(),
          profile: z
            .object({
              name: z.string(),
              diet: z.enum(DIET_TYPES),
              allergens: z.array(z.string()),
              maxBudgetRupees: z.number(),
              maxBudgetINR: z.string(),
              city: z.string(),
              deliveryAddress: z.string(),
              spicePreference: z.enum(["mild", "medium", "spicy"]),
            })
            .optional(),
          error: errorSchema.optional(),
        },
      },
      async (_args, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const profile = await getUserProfile(userId);
        if (!profile) {
          return errResult("NOT_FOUND", "User profile not found.", "Verify the Bearer token belongs to an existing user.");
        }
        return okResult({
          ok: true,
          profile: {
            name: profile.name,
            diet: profile.diet,
            allergens: profile.allergens,
            maxBudgetRupees: profile.maxBudgetPaise / 100,
            maxBudgetINR: formatINR(profile.maxBudgetPaise),
            city: profile.city,
            deliveryAddress: profile.deliveryAddress,
            spicePreference: profile.spicePreference,
          },
        });
      },
    );

    server.registerTool(
      "search_restaurants",
      {
        title: "Search Restaurants",
        description:
          "Search up to 8 open restaurants with up to 3 matching dishes per restaurant, annotated with server-side diet/allergen safety results. Free-text restaurant descriptions are never returned. Pass filters like city, cuisine, veg, maxPriceRupees, minRating, maxEtaMinutes, spice, excludedAllergens, or onlySafe=true.",
        inputSchema: {
          query: z.string().optional().describe("Dish name, cuisine keyword, or restaurant name"),
          city: z.string().optional().describe("City filter, e.g. Bengaluru"),
          cuisine: z.string().optional().describe("Cuisine filter, e.g. South Indian, Jain, Biryani"),
          veg: z.boolean().optional().describe("Set true to include only vegetarian-safe options"),
          maxPriceRupees: z.number().positive().optional().describe("Maximum price per dish in INR"),
          minRating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating"),
          maxEtaMinutes: z.number().int().positive().max(240).optional().describe("Maximum ETA in minutes"),
          spice: z.enum(["mild", "medium", "spicy"]).optional().describe("Preferred spice level"),
          excludedAllergens: z.array(z.string()).optional().describe("Additional allergens to exclude"),
          diet: z.enum(DIET_TYPES).optional().describe("Optional stricter diet override"),
          onlySafe: z.boolean().optional().default(false).describe("Hide dishes failing safety checks"),
        },
        outputSchema: {
          ok: z.boolean(),
          count: z.number().optional(),
          restaurants: z.array(restaurantSummarySchema).optional(),
          error: errorSchema.optional(),
        },
      },
      async (args, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const profile = await getUserProfile(userId);
        const results = await searchRestaurants(
          {
            query: args.query,
            city: args.city,
            cuisine: args.cuisine,
            veg: args.veg,
            maxPricePaise: args.maxPriceRupees ? rupeesToPaise(args.maxPriceRupees) : undefined,
            minRating: args.minRating,
            maxEtaMinutes: args.maxEtaMinutes,
            spice: args.spice,
            excludedAllergens: args.excludedAllergens,
            diet: args.diet,
            onlySafe: args.onlySafe,
          },
          profile
            ? {
                diet: profile.diet,
                allergens: profile.allergens,
                maxBudgetPaise: profile.maxBudgetPaise,
              }
            : undefined,
        );
        const sanitized = results.map(sanitizeRestaurant);
        return okResult({ ok: true, count: sanitized.length, restaurants: sanitized });
      },
    );

    server.registerTool(
      "get_menu",
      {
        title: "Get Restaurant Menu",
        description:
          "Return the full menu of a single restaurant by its UUID, with server-side safety annotations on every dish. Free-text restaurant descriptions are never returned.",
        inputSchema: {
          restaurantId: z.string().uuid().describe("Restaurant UUID returned by search_restaurants"),
        },
        outputSchema: {
          ok: z.boolean(),
          restaurant: restaurantSummarySchema.omit({ matchingDishes: true }).optional(),
          menu: z.array(dishSchema).optional(),
          error: errorSchema.optional(),
        },
      },
      async ({ restaurantId }, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const profile = await getUserProfile(userId);
        const found = await getMenu(
          restaurantId,
          profile
            ? {
                diet: profile.diet,
                allergens: profile.allergens,
                maxBudgetPaise: profile.maxBudgetPaise,
              }
            : undefined,
        );
        if (!found) {
          return errResult(
            "NOT_FOUND",
            "Restaurant not found.",
            "Call search_restaurants first to obtain a valid restaurantId.",
          );
        }
        const { matchingDishes, ...restInfo } = sanitizeRestaurant(found);
        return okResult({ ok: true, restaurant: restInfo, menu: matchingDishes });
      },
    );

    server.registerTool(
      "set_cart_limits",
      {
        title: "Save Stricter Limits on Cart",
        description:
          "Save any extra diet, allergen, budget, spice, or max ETA limit stated by the user onto their cart. Server-side guardrails always enforce the stricter rule between profile and cart limits.",
        inputSchema: {
          diet: z.enum(DIET_TYPES).nullable().optional(),
          allergens: z.array(z.string()).optional(),
          maxBudgetRupees: z.number().positive().max(50000).nullable().optional(),
          spice: z.enum(["mild", "medium", "spicy"]).nullable().optional(),
          maxEtaMinutes: z.number().int().positive().max(240).nullable().optional(),
        },
        outputSchema: {
          ok: z.boolean(),
          cart: cartSchema.optional(),
          error: errorSchema.optional(),
        },
      },
      async (args, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const cart = await setCartLimits(userId, {
          diet: args.diet,
          allergens: args.allergens,
          maxBudgetPaise:
            args.maxBudgetRupees === null
              ? null
              : args.maxBudgetRupees !== undefined
                ? rupeesToPaise(args.maxBudgetRupees)
                : undefined,
          spice: args.spice,
          maxEtaMinutes: args.maxEtaMinutes,
        });
        return okResult({ ok: true, cart: serializeCart(cart) });
      },
    );

    server.registerTool(
      "add_to_cart",
      {
        title: "Add Dish to Cart",
        description:
          "Add a dish UUID to the authenticated user's cart after checking restaurant open status, diet, allergens, and availability server-side. Only one restaurant is allowed per cart. Returns structured error codes (ALLERGEN_BLOCKED, DIET_BLOCKED, RESTAURANT_CLOSED, CROSS_RESTAURANT) when blocked.",
        inputSchema: {
          menuItemId: z.string().uuid().describe("Dish UUID from search_restaurants or get_menu"),
          quantity: z.number().int().min(1).max(20).default(1),
          notes: z.string().max(200).optional(),
          replaceRestaurant: z
            .boolean()
            .optional()
            .default(false)
            .describe("Only set true if the user agreed to replace items from another restaurant"),
        },
        outputSchema: {
          ok: z.boolean(),
          cart: cartSchema.optional(),
          error: errorSchema.optional(),
        },
      },
      async (args, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const result = await addItemToCart(userId, args);
        if (!result.ok || !result.cart) {
          return mapGuardrailError(result.guardrails, result.error ?? "Unable to add item to cart.");
        }
        return okResult({ ok: true, cart: serializeCart(result.cart) });
      },
    );

    server.registerTool(
      "update_cart_item",
      {
        title: "Update or Remove Cart Item",
        description:
          "Change the quantity of an existing dish in the user's cart. Set quantity=0 to remove the item from the cart.",
        inputSchema: {
          menuItemId: z.string().uuid().describe("Dish UUID currently in the cart"),
          quantity: z.number().int().min(0).max(20).describe("New quantity (0 removes the item)"),
        },
        outputSchema: {
          ok: z.boolean(),
          cart: cartSchema.optional(),
          error: errorSchema.optional(),
        },
      },
      async ({ menuItemId, quantity }, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const cart = await updateCartItemQuantity(userId, menuItemId, quantity);
        return okResult({ ok: true, cart: serializeCart(cart) });
      },
    );

    server.registerTool(
      "view_cart",
      {
        title: "View Cart",
        description:
          "Return the authenticated user's current cart with itemized INR totals (subtotal, 5% GST, delivery fee), ETA, and guardrail status.",
        inputSchema: {},
        outputSchema: {
          ok: z.boolean(),
          cart: cartSchema.optional(),
          error: errorSchema.optional(),
        },
      },
      async (_args, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const cart = await getCart(userId);
        return okResult({ ok: true, cart: serializeCart(cart) });
      },
    );

    server.registerTool(
      "preview_order",
      {
        title: "Preview Order (Checkout Quote)",
        description:
          "Validate all server-side guardrails (diet, allergens, budget, open restaurant, ETA) and create a single-use confirmationId valid for 10 minutes. Does NOT place the order. Present the itemized summary and final INR total to the user and ask for explicit 'yes' confirmation before calling place_order.",
        inputSchema: {
          deliveryAddress: z.string().max(300).optional(),
          instructions: z.string().max(300).optional(),
        },
        outputSchema: {
          ok: z.boolean(),
          confirmationId: z.string().optional(),
          expiresInSeconds: z.number().optional(),
          summary: z
            .object({
              restaurantName: z.string(),
              itemCount: z.number(),
              subtotalPaise: z.number(),
              taxPaise: z.number(),
              deliveryFeePaise: z.number(),
              totalPaise: z.number(),
              totalINR: z.string(),
              estimatedMinutes: z.number(),
              deliveryAddress: z.string(),
            })
            .optional(),
          cart: cartSchema.optional(),
          error: errorSchema.optional(),
        },
      },
      async (args, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const quote = await previewOrder(userId, args);
        if (!quote.ok || !quote.confirmationId || !quote.summary) {
          if (quote.cart.items.length === 0) {
            return errResult(
              "EMPTY_CART",
              quote.error ?? "Your cart is empty.",
              "Search for safe dishes with search_restaurants and add at least one item with add_to_cart.",
            );
          }
          return mapGuardrailError(quote.guardrails, quote.error ?? "Checkout blocked.");
        }
        return okResult({
          ok: true,
          confirmationId: quote.confirmationId,
          expiresInSeconds: quote.expiresInSeconds ?? 600,
          summary: {
            ...quote.summary,
            totalINR: formatINR(quote.summary.totalPaise),
          },
          cart: serializeCart(quote.cart),
        });
      },
    );

    server.registerTool(
      "place_order",
      {
        title: "Place Confirmed Order",
        description:
          "Atomically consume a single-use confirmationId from preview_order and place the food order. ONLY call this tool AFTER the user has seen the preview_order summary and explicitly replied 'yes' / confirmed. Never call this without explicit user approval.",
        inputSchema: {
          confirmed: z
            .literal(true)
            .describe("Must be true ONLY after the user explicitly says yes to the preview summary."),
          confirmationId: z
            .string()
            .uuid()
            .describe("Single-use UUID returned by preview_order for the unchanged cart."),
          deliveryAddress: z.string().max(300).optional(),
          instructions: z.string().max(300).optional(),
        },
        outputSchema: {
          ok: z.boolean(),
          order: z
            .object({
              id: z.string(),
              orderNumber: z.string(),
              status: z.string(),
              totalPaise: z.number(),
              totalINR: z.string(),
              estimatedMinutes: z.number(),
              estimatedDeliveryAt: z.string(),
              restaurantName: z.string(),
            })
            .optional(),
          error: errorSchema.optional(),
        },
      },
      async (args, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const result = await placeOrder(userId, args);
        if (!result.ok || !result.order) {
          const msg = result.error ?? "Unable to place order.";
          const lower = msg.toLowerCase();
          if (lower.includes("confirmation")) {
            return errResult(
              "CONFIRMATION_INVALID",
              msg,
              "Call preview_order to generate a fresh confirmationId, show the updated summary, and ask the user to confirm again.",
            );
          }
          if (lower.includes("empty")) {
            return errResult("EMPTY_CART", msg, "Add safe items with add_to_cart first.");
          }
          if (lower.includes("budget")) {
            return errResult("BUDGET_EXCEEDED", msg, "Reduce cart total to stay within budget, then call preview_order.");
          }
          if (lower.includes("allerg")) {
            return errResult("ALLERGEN_BLOCKED", msg, "Remove the unsafe item with update_cart_item(quantity=0).");
          }
          if (lower.includes("diet")) {
            return errResult("DIET_BLOCKED", msg, "Remove the conflicting item with update_cart_item(quantity=0).");
          }
          if (lower.includes("closed")) {
            return errResult("RESTAURANT_CLOSED", msg, "Switch to an open restaurant using search_restaurants.");
          }
          return errResult("CONFIRMATION_INVALID", msg, "Call preview_order and ask the user for explicit confirmation.");
        }
        return okResult({
          ok: true,
          order: {
            ...result.order,
            totalINR: formatINR(result.order.totalPaise),
          },
        });
      },
    );

    server.registerTool(
      "track_order",
      {
        title: "Track Order",
        description:
          "Track a specific order by UUID or order number (e.g. TG-A1B2C3). Status (PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, CANCELLED) is calculated from timestamps and SIM_SPEED.",
        inputSchema: {
          orderId: z.string().min(1).describe("Order UUID or order number"),
        },
        outputSchema: {
          ok: z.boolean(),
          order: orderSummarySchema.optional(),
          error: errorSchema.optional(),
        },
      },
      async ({ orderId }, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const order = await trackOrder(userId, orderId);
        if (!order) {
          return errResult(
            "NOT_FOUND",
            "Order not found for this user.",
            "Call list_orders to view the user's orders.",
          );
        }
        return okResult({
          ok: true,
          order: {
            id: order.id,
            orderNumber: order.orderNumber,
            restaurantName: order.restaurantName,
            status: order.lifecycleStatus,
            canCancel: order.canCancel,
            totalPaise: order.totalPaise,
            totalINR: formatINR(order.totalPaise),
            estimatedMinutes: order.estimatedMinutes,
            estimatedDeliveryAt: order.estimatedDeliveryAt,
            deliveryAddress: order.deliveryAddress,
            items: order.items.map((i) => ({
              name: i.name,
              quantity: i.quantity,
              unitPricePaise: i.unitPricePaise,
              diet: i.diet,
              allergens: i.allergens,
            })),
          },
        });
      },
    );

    server.registerTool(
      "list_orders",
      {
        title: "List Orders",
        description: "List all past and active orders belonging to the authenticated user.",
        inputSchema: {},
        outputSchema: {
          ok: z.boolean(),
          orders: z.array(orderSummarySchema).optional(),
          error: errorSchema.optional(),
        },
      },
      async (_args, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const orders = await listUserOrders(userId);
        return okResult({
          ok: true,
          orders: orders.map((order) => ({
            id: order.id,
            orderNumber: order.orderNumber,
            restaurantName: order.restaurantName,
            status: order.lifecycleStatus,
            canCancel: order.canCancel,
            totalPaise: order.totalPaise,
            totalINR: formatINR(order.totalPaise),
            estimatedMinutes: order.estimatedMinutes,
            estimatedDeliveryAt: order.estimatedDeliveryAt,
            deliveryAddress: order.deliveryAddress,
            items: order.items.map((i) => ({
              name: i.name,
              quantity: i.quantity,
              unitPricePaise: i.unitPricePaise,
              diet: i.diet,
              allergens: i.allergens,
            })),
          })),
        });
      },
    );

    server.registerTool(
      "cancel_order",
      {
        title: "Cancel Order",
        description:
          "Cancel an order owned by the authenticated user. Cancellation is only allowed while status is PLACED or ACCEPTED.",
        inputSchema: {
          orderId: z.string().uuid().describe("Order UUID to cancel"),
        },
        outputSchema: {
          ok: z.boolean(),
          order: orderSummarySchema.optional(),
          error: errorSchema.optional(),
        },
      },
      async ({ orderId }, extra) => {
        const userId = getAuthenticatedUserId(extra);
        if (!userId) {
          return errResult("UNAUTHORIZED", "Missing authenticated user.", "Provide a valid Bearer token.");
        }
        const result = await cancelOrder(userId, orderId);
        if (!result.ok || !result.order) {
          const msg = result.error ?? "Unable to cancel order.";
          const isNotFound = msg.toLowerCase().includes("not found");
          return errResult(
            isNotFound ? "NOT_FOUND" : "CANCEL_NOT_ALLOWED",
            msg,
            isNotFound
              ? "Call list_orders to verify the order UUID."
              : "Inform the user that preparation has already started and cancellation is no longer possible.",
          );
        }
        const order = result.order;
        return okResult({
          ok: true,
          order: {
            id: order.id,
            orderNumber: order.orderNumber,
            restaurantName: order.restaurantName,
            status: order.lifecycleStatus,
            canCancel: order.canCancel,
            totalPaise: order.totalPaise,
            totalINR: formatINR(order.totalPaise),
            estimatedMinutes: order.estimatedMinutes,
            estimatedDeliveryAt: order.estimatedDeliveryAt,
            deliveryAddress: order.deliveryAddress,
            items: order.items.map((i) => ({
              name: i.name,
              quantity: i.quantity,
              unitPricePaise: i.unitPricePaise,
              diet: i.diet,
              allergens: i.allergens,
            })),
          },
        });
      },
    );
  },
  {
    serverInfo: {
      name: "twiggy-genie-mcp",
      version: "1.0.0",
    },
  },
);

const authedHandler = withMcpAuth(
  mcpHandler,
  async (_req, bearerToken) => {
    if (!bearerToken) return undefined;
    const jwtSession = await verifySessionToken(bearerToken);
    if (jwtSession) {
      return {
        token: bearerToken,
        clientId: jwtSession.userId,
        scopes: ["mcp"],
        extra: { userId: jwtSession.userId, role: jwtSession.role },
      };
    }
    const apiSession = await verifyApiToken(bearerToken);
    if (apiSession) {
      return {
        token: bearerToken,
        clientId: apiSession.userId,
        scopes: ["mcp"],
        extra: { userId: apiSession.userId, role: apiSession.role },
      };
    }
    return undefined;
  },
  { required: true },
);

export { authedHandler as GET, authedHandler as POST, authedHandler as DELETE };
