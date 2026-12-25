import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import {
  addItemToCart,
  cancelOrder,
  clearCart,
  getCart,
  getMenu,
  getOrderById,
  getUserProfile,
  listUserOrders,
  placeConfirmedOrder,
  prepareCheckoutQuote,
  searchRestaurants,
  setCartLimits,
  updateCartItemQuantity,
} from "@/lib/services";
import { DIET_TYPES, rupeesToPaise } from "@/lib/utils";

function jsonContent(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function buildMcpHandler(userId: string) {
  return createMcpHandler((server) => {
    server.registerTool(
      "get_user_safety_profile",
      {
        title: "Get User Safety Profile",
        description:
          "Returns the authenticated user's dietary preference, allergens to block, max INR budget cap, and delivery address.",
        inputSchema: {},
      },
      async () => {
        const profile = await getUserProfile(userId);
        if (!profile) {
          return jsonContent({ ok: false, error: "Profile not found." });
        }
        return jsonContent({ ok: true, profile });
      },
    );

    server.registerTool(
      "search_safe_food",
      {
        title: "Search Restaurants and Menu Items",
        description:
          "Searches up to 8 open restaurants and up to 3 matching dishes per restaurant from Neon Postgres, annotated with server-side diet, allergen, and availability guardrail checks.",
        inputSchema: {
          query: z.string().optional().describe("Dish name, restaurant name, or ingredient"),
          city: z.string().optional().describe("City name, e.g. Bengaluru"),
          cuisine: z.string().optional().describe("Cuisine filter, e.g. South Indian, Biryani, Jain"),
          area: z.string().optional().describe("Neighbourhood or area, e.g. Indiranagar"),
          veg: z.boolean().optional().describe("Filter strictly for vegetarian options"),
          maxPriceRupees: z
            .number()
            .positive()
            .optional()
            .describe("Maximum single-item price in INR"),
          minRating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating"),
          maxEtaMinutes: z.number().int().positive().max(240).optional().describe("Maximum ETA in minutes"),
          spice: z.enum(["mild", "medium", "spicy"]).optional().describe("Preferred spice level"),
          excludedAllergens: z.array(z.string()).optional().describe("Extra allergens to exclude"),
          diet: z.enum(DIET_TYPES).optional().describe("Optional stricter diet override"),
          onlySafe: z
            .boolean()
            .optional()
            .default(false)
            .describe("If true, hide items blocked by the user's safety profile"),
        },
      },
      async ({
        query,
        city,
        cuisine,
        area,
        veg,
        maxPriceRupees,
        minRating,
        maxEtaMinutes,
        spice,
        excludedAllergens,
        diet,
        onlySafe,
      }) => {
        const profile = await getUserProfile(userId);
        const results = await searchRestaurants(
          {
            query,
            city,
            cuisine,
            area,
            veg,
            maxPricePaise: maxPriceRupees ? rupeesToPaise(maxPriceRupees) : undefined,
            minRating,
            maxEtaMinutes,
            spice,
            excludedAllergens,
            diet,
            onlySafe,
          },
          profile
            ? {
                diet: profile.diet,
                allergens: profile.allergens,
                maxBudgetPaise: profile.maxBudgetPaise,
              }
            : undefined,
        );
        return jsonContent({ ok: true, count: results.length, restaurants: results });
      },
    );

    server.registerTool(
      "get_menu",
      {
        title: "Get Restaurant Menu",
        description: "Fetches the full menu for a restaurant with server-side safety annotations.",
        inputSchema: {
          restaurantId: z.string().uuid().describe("UUID of the restaurant"),
        },
      },
      async ({ restaurantId }) => {
        const profile = await getUserProfile(userId);
        const restaurant = await getMenu(
          restaurantId,
          profile
            ? {
                diet: profile.diet,
                allergens: profile.allergens,
                maxBudgetPaise: profile.maxBudgetPaise,
              }
            : undefined,
        );
        if (!restaurant) {
          return jsonContent({ ok: false, error: "Restaurant not found." });
        }
        return jsonContent({ ok: true, restaurant, menu: restaurant.matchingItems });
      },
    );

    server.registerTool(
      "set_cart_limits",
      {
        title: "Save Stricter Limits on Cart",
        description:
          "Saves any extra diet, allergen, budget, spice, or max ETA limits the user states in conversation onto the cart so the server enforces the stricter rule.",
        inputSchema: {
          diet: z.enum(DIET_TYPES).nullable().optional(),
          allergens: z.array(z.string()).optional(),
          maxBudgetRupees: z.number().positive().max(50000).nullable().optional(),
          spice: z.enum(["mild", "medium", "spicy"]).nullable().optional(),
          maxEtaMinutes: z.number().int().positive().max(240).nullable().optional(),
        },
      },
      async ({ diet, allergens, maxBudgetRupees, spice, maxEtaMinutes }) => {
        const cart = await setCartLimits(userId, {
          diet,
          allergens,
          maxBudgetPaise:
            maxBudgetRupees === null
              ? null
              : maxBudgetRupees !== undefined
                ? rupeesToPaise(maxBudgetRupees)
                : undefined,
          spice,
          maxEtaMinutes,
        });
        return jsonContent({ ok: true, cart });
      },
    );

    server.registerTool(
      "get_cart",
      {
        title: "Get Cart",
        description: "Returns the user's current cart, GST + delivery pricing, ETA, and guardrail status.",
        inputSchema: {},
      },
      async () => {
        const cart = await getCart(userId);
        return jsonContent({ ok: true, cart });
      },
    );

    server.registerTool(
      "add_to_cart",
      {
        title: "Add Item to Cart",
        description:
          "Adds a menu item to the cart after running server-side diet, allergen, and availability guardrails. Unsafe items are blocked.",
        inputSchema: {
          menuItemId: z.string().uuid().describe("UUID of the menu item"),
          quantity: z.number().int().min(1).max(20).default(1),
          notes: z.string().max(200).optional(),
          replaceRestaurant: z
            .boolean()
            .optional()
            .default(false)
            .describe("Set true only when switching from another restaurant in the cart"),
        },
      },
      async ({ menuItemId, quantity, notes, replaceRestaurant }) => {
        const result = await addItemToCart(userId, {
          menuItemId,
          quantity,
          notes,
          replaceRestaurant,
        });
        return jsonContent(result);
      },
    );

    server.registerTool(
      "update_cart_item",
      {
        title: "Update Cart Item Quantity",
        description: "Updates quantity for a cart item (set quantity to 0 to remove).",
        inputSchema: {
          menuItemId: z.string().uuid(),
          quantity: z.number().int().min(0).max(20),
        },
      },
      async ({ menuItemId, quantity }) => {
        const cart = await updateCartItemQuantity(userId, menuItemId, quantity);
        return jsonContent({ ok: true, cart });
      },
    );

    server.registerTool(
      "clear_cart",
      {
        title: "Clear Cart",
        description: "Removes all items from the user's cart.",
        inputSchema: {},
      },
      async () => {
        const cart = await clearCart(userId);
        return jsonContent({ ok: true, cart });
      },
    );

    server.registerTool(
      "prepare_checkout",
      {
        title: "Prepare Checkout Summary",
        description:
          "Validates the entire cart against diet, allergen, and budget guardrails, computes INR totals and ETA, and returns a confirmationToken. Does NOT place the order.",
        inputSchema: {
          deliveryAddress: z.string().max(300).optional(),
          instructions: z.string().max(300).optional(),
        },
      },
      async ({ deliveryAddress, instructions }) => {
        const quote = await prepareCheckoutQuote(userId, {
          deliveryAddress,
          instructions,
        });
        return jsonContent(quote);
      },
    );

    server.registerTool(
      "place_order",
      {
        title: "Place Confirmed Order",
        description:
          "Places the food order ONLY after the user explicitly says yes to the checkout summary. Requires confirmed=true and the confirmationToken returned by prepare_checkout.",
        inputSchema: {
          confirmed: z
            .literal(true)
            .describe("Must be true ONLY after explicit user confirmation ('yes')."),
          confirmationId: z
            .string()
            .uuid()
            .optional()
            .describe("One-time confirmationId returned by prepare_checkout."),
          confirmationToken: z
            .string()
            .min(10)
            .optional()
            .describe("Alias for confirmationId returned by prepare_checkout."),
          deliveryAddress: z.string().max(300).optional(),
          instructions: z.string().max(300).optional(),
        },
      },
      async ({ confirmed, confirmationId, confirmationToken, deliveryAddress, instructions }) => {
        const result = await placeConfirmedOrder(userId, {
          confirmed,
          confirmationId,
          confirmationToken,
          deliveryAddress,
          instructions,
        });
        return jsonContent(result);
      },
    );

    server.registerTool(
      "list_orders",
      {
        title: "List Orders",
        description: "Lists the user's past and active orders with status timelines and ETA.",
        inputSchema: {},
      },
      async () => {
        const orders = await listUserOrders(userId);
        return jsonContent({ ok: true, orders });
      },
    );

    server.registerTool(
      "get_order_status",
      {
        title: "Get Order Status",
        description: "Fetches live status (computed from timestamps and SIM_SPEED) and event history for an order.",
        inputSchema: {
          orderId: z.string().min(1),
        },
      },
      async ({ orderId }) => {
        const order = await getOrderById(userId, orderId);
        if (!order) {
          return jsonContent({ ok: false, error: "Order not found." });
        }
        return jsonContent({ ok: true, order });
      },
    );

    server.registerTool(
      "cancel_order",
      {
        title: "Cancel Order",
        description: "Cancels an order only while its status is PLACED or ACCEPTED.",
        inputSchema: {
          orderId: z.string().uuid(),
        },
      },
      async ({ orderId }) => {
        const result = await cancelOrder(userId, orderId);
        return jsonContent(result);
      },
    );
  });
}

async function authenticatedMcpHandler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return new Response(
      JSON.stringify({
        error: "Unauthorized MCP request. Sign in or provide a valid Bearer token.",
      }),
      {
        status: 401,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  const handler = buildMcpHandler(session.userId);
  return handler(req);
}

export {
  authenticatedMcpHandler as GET,
  authenticatedMcpHandler as POST,
  authenticatedMcpHandler as OPTIONS,
};
