import { config } from "dotenv";
config({ path: ".env.local" });

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { hashPassword } from "../src/lib/auth/password";
import { getDb, menuItems, restaurants, userPreferences, users } from "../src/lib/db";
import type { DietType } from "../src/lib/utils";

interface SeedMenuItem {
  slug: string;
  name: string;
  description: string;
  category: string;
  pricePaise: number;
  diet: DietType;
  allergens: string[];
  ingredients: string[];
  spiceLevel: "mild" | "medium" | "spicy";
  calories?: number;
}

interface SeedRestaurant {
  slug: string;
  name: string;
  description: string;
  cuisines: string[];
  area: string;
  city: string;
  lat?: number;
  lng?: number;
  rating: number;
  distanceKm: number;
  avgPrepMinutes: number;
  deliveryFeePaise: number;
  isVegOnly: boolean;
  kitchenLoad: number;
  items: SeedMenuItem[];
}

const SAMPLE_RESTAURANTS: SeedRestaurant[] = [
  {
    slug: "satvik-bhojanalaya",
    name: "Satvik Bhojanalaya",
    description: "Pure vegetarian & Jain-friendly homestyle Indian meals prepared in separate cookware.",
    cuisines: ["North Indian", "Jain", "Thali"],
    area: "Indiranagar",
    city: "Bengaluru",
    lat: 12.9784,
    lng: 77.6408,
    rating: 4.7,
    distanceKm: 1.8,
    avgPrepMinutes: 18,
    deliveryFeePaise: 3000,
    isVegOnly: true,
    kitchenLoad: 1.0,
    items: [
      {
        slug: "jain-dal-tadka-jeera-rice",
        name: "Jain Dal Tadka & Jeera Rice",
        description: "No onion, no garlic yellow lentil dal tempered with cumin and served with fragrant rice.",
        category: "Combos",
        pricePaise: 24900,
        diet: "jain",
        allergens: ["dairy"],
        ingredients: ["toor dal", "ghee", "cumin", "basmati rice", "turmeric", "coriander"],
        spiceLevel: "mild",
        calories: 540,
      },
      {
        slug: "vegan-chana-masala-bowl",
        name: "Vegan Chana Masala Bowl",
        description: "Slow-simmered chickpea curry cooked in cold-pressed oil with steamed rice.",
        category: "Bowls",
        pricePaise: 22900,
        diet: "vegan",
        allergens: [],
        ingredients: ["chickpeas", "tomato", "onion", "garlic", "ginger", "garam masala", "rice"],
        spiceLevel: "medium",
        calories: 490,
      },
      {
        slug: "paneer-butter-masala-combo",
        name: "Paneer Butter Masala & 2 Roti",
        description: "Creamy cashew-tomato gravy with soft cottage cheese and whole wheat rotis.",
        category: "Combos",
        pricePaise: 31900,
        diet: "veg",
        allergens: ["dairy", "tree_nuts", "gluten"],
        ingredients: ["paneer", "cashews", "butter", "cream", "tomato", "wheat"],
        spiceLevel: "mild",
        calories: 680,
      },
    ],
  },
  {
    slug: "millet-and-more",
    name: "Millet & More Kitchen",
    description: "Nut-free, clean South Indian bowls, dosas, and high-protein millet meals.",
    cuisines: ["South Indian", "Healthy", "Bowls"],
    area: "Koramangala",
    city: "Bengaluru",
    lat: 12.9352,
    lng: 77.6245,
    rating: 4.6,
    distanceKm: 2.6,
    avgPrepMinutes: 16,
    deliveryFeePaise: 2500,
    isVegOnly: true,
    kitchenLoad: 0.95,
    items: [
      {
        slug: "ragi-dosa-sambar",
        name: "Crispy Ragi Dosa with Sambar",
        description: "Gluten-free finger millet crepe served with fresh vegetable sambar and coconut chutney.",
        category: "Dosas",
        pricePaise: 15900,
        diet: "vegan",
        allergens: [],
        ingredients: ["ragi", "urad dal", "rice", "coconut", "vegetables", "curry leaves"],
        spiceLevel: "mild",
        calories: 360,
      },
      {
        slug: "peanut-poha-classic",
        name: "Indori Peanut Poha",
        description: "Flattened rice tossed with roasted peanuts, mustard seeds, pomegranate, and lime.",
        category: "Breakfast",
        pricePaise: 13900,
        diet: "vegan",
        allergens: ["peanuts", "mustard"],
        ingredients: ["poha", "peanuts", "mustard seeds", "onion", "pomegranate", "lime"],
        spiceLevel: "mild",
        calories: 320,
      },
      {
        slug: "fox-tail-millet-khichdi",
        name: "Foxtail Millet Dal Khichdi",
        description: "Comforting gluten-free, nut-free khichdi with seasonal veggies and roasted cumin.",
        category: "Bowls",
        pricePaise: 21900,
        diet: "vegan",
        allergens: [],
        ingredients: ["foxtail millet", "moong dal", "carrot", "beans", "cumin", "turmeric"],
        spiceLevel: "mild",
        calories: 410,
      },
    ],
  },
  {
    slug: "spice-route-biryani",
    name: "Spice Route Biryani House",
    description: "Hyderabadi & Bengaluru-style dum biryanis, kebabs, and refreshing raitas.",
    cuisines: ["Biryani", "Hyderabadi", "Kebabs"],
    area: "HSR Layout",
    city: "Bengaluru",
    lat: 12.9116,
    lng: 77.6389,
    rating: 4.5,
    distanceKm: 3.4,
    avgPrepMinutes: 24,
    deliveryFeePaise: 4000,
    isVegOnly: false,
    kitchenLoad: 1.1,
    items: [
      {
        slug: "hyderabadi-chicken-dum-biryani",
        name: "Hyderabadi Chicken Dum Biryani",
        description: "Aromatic basmati rice layered with marinated chicken, saffron, mint, and fried onions.",
        category: "Biryani",
        pricePaise: 32900,
        diet: "non-veg",
        allergens: ["dairy"],
        ingredients: ["chicken", "basmati rice", "yogurt", "saffron", "mint", "ghee", "spices"],
        spiceLevel: "spicy",
        calories: 720,
      },
      {
        slug: "egg-dum-biryani",
        name: "Masala Egg Dum Biryani",
        description: "Spiced boiled eggs layered in fragrant saffron biryani rice with salan.",
        category: "Biryani",
        pricePaise: 25900,
        diet: "eggetarian",
        allergens: ["eggs", "dairy", "peanuts", "sesame"],
        ingredients: ["eggs", "basmati rice", "yogurt", "peanuts", "sesame", "mint"],
        spiceLevel: "medium",
        calories: 610,
      },
      {
        slug: "veg-subz-dum-biryani",
        name: "Subz Dum Biryani (Dairy-Free)",
        description: "Fragrant vegetable dum biryani cooked in coconut milk and whole spices.",
        category: "Biryani",
        pricePaise: 26900,
        diet: "vegan",
        allergens: [],
        ingredients: ["basmati rice", "carrots", "peas", "beans", "mint", "coconut milk", "spices"],
        spiceLevel: "medium",
        calories: 560,
      },
    ],
  },
];

function loadDatasetFromDisk(): SeedRestaurant[] | null {
  const dataDir = path.join(process.cwd(), "data");
  if (!existsSync(dataDir)) return null;
  const jsonFiles = readdirSync(dataDir).filter((f) => f.endsWith(".json"));
  if (jsonFiles.length === 0) return null;

  const target = path.join(dataDir, jsonFiles[0]);
  try {
    const raw = JSON.parse(readFileSync(target, "utf8"));
    if (Array.isArray(raw) && raw.length > 0 && raw[0]?.slug && Array.isArray(raw[0]?.items)) {
      console.log(`Loaded dataset from data/${jsonFiles[0]} (${raw.length} restaurants).`);
      return raw as SeedRestaurant[];
    }
    console.log(
      `Found data/${jsonFiles[0]}, but its schema does not match SeedRestaurant[]. Falling back to sample Indian dataset — please adapt scripts/seed.ts to your dataset format.`,
    );
    return null;
  } catch (err) {
    console.warn(`Could not parse data/${jsonFiles[0]}:`, err);
    return null;
  }
}

async function seed() {
  const db = getDb();
  const dataset = loadDatasetFromDisk() ?? SAMPLE_RESTAURANTS;

  for (const r of dataset) {
    const [upsertedRestaurant] = await db
      .insert(restaurants)
      .values({
        slug: r.slug,
        name: r.name,
        description: r.description,
        cuisines: r.cuisines,
        area: r.area,
        city: r.city,
        lat: r.lat ?? null,
        lng: r.lng ?? null,
        rating: r.rating,
        distanceKm: r.distanceKm,
        avgPrepMinutes: r.avgPrepMinutes,
        deliveryFeePaise: r.deliveryFeePaise,
        isVegOnly: r.isVegOnly,
        isOpen: true,
        kitchenLoad: r.kitchenLoad,
      })
      .onConflictDoUpdate({
        target: restaurants.slug,
        set: {
          name: r.name,
          description: r.description,
          cuisines: r.cuisines,
          area: r.area,
          city: r.city,
          lat: r.lat ?? null,
          lng: r.lng ?? null,
          rating: r.rating,
          distanceKm: r.distanceKm,
          avgPrepMinutes: r.avgPrepMinutes,
          deliveryFeePaise: r.deliveryFeePaise,
          isVegOnly: r.isVegOnly,
          kitchenLoad: r.kitchenLoad,
        },
      })
      .returning();

    for (const item of r.items) {
      await db
        .insert(menuItems)
        .values({
          restaurantId: upsertedRestaurant.id,
          slug: item.slug,
          name: item.name,
          description: item.description,
          category: item.category,
          pricePaise: item.pricePaise,
          diet: item.diet,
          allergens: item.allergens,
          ingredients: item.ingredients,
          spiceLevel: item.spiceLevel,
          calories: item.calories ?? null,
          isAvailable: true,
        })
        .onConflictDoUpdate({
          target: [menuItems.restaurantId, menuItems.slug],
          set: {
            name: item.name,
            description: item.description,
            category: item.category,
            pricePaise: item.pricePaise,
            diet: item.diet,
            allergens: item.allergens,
            ingredients: item.ingredients,
            spiceLevel: item.spiceLevel,
            calories: item.calories ?? null,
            isAvailable: true,
          },
        });
    }
  }

  // Ensure a demo account exists for quick testing
  const demoEmail = "demo@twiggygenie.local";
  const [existingDemo] = await db
    .select()
    .from(users)
    .where(eq(users.email, demoEmail))
    .limit(1);

  if (!existingDemo) {
    const passwordHash = await hashPassword("TwiggySafe123!");
    const [demoUser] = await db
      .insert(users)
      .values({
        name: "Asha (Demo)",
        email: demoEmail,
        passwordHash,
        role: "user",
      })
      .returning();

    await db.insert(userPreferences).values({
      userId: demoUser.id,
      diet: "veg",
      allergens: ["peanuts"],
      maxBudgetPaise: 50000, // ₹500
      spicePreference: "medium",
      deliveryAddress: "100 Feet Road, Indiranagar, Bengaluru",
      notes: "Prefer eco-friendly cutlery.",
    });
    console.log("Created demo user: demo@twiggygenie.local / TwiggySafe123!");
  }

  console.log(`Seeded ${dataset.length} restaurants successfully.`);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
