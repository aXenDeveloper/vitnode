/**
 * Seed a fresh local demo store through the same AdminCP endpoints as staff.
 * Run explicitly with bun run scripts/demo/commerce.ts on a disposable DB.
 */
import { api, Client, CORE_PLUGIN } from "./lib/client";

const pluginId = "@vitnode/commerce";
const products = api(pluginId, "/admin/products");
const settings = api(pluginId, "/admin/settings");

const catalog: [string, string, string, number][] = [
  ["Field Notes", "Reading", "Explore the monthly reading list.", 900],
  ["Book Club", "Reading", "Join the community reading circle.", 1200],
  ["Photo Walks", "Events", "Meet other photographers in your city.", 1900],
  ["Klub Łódź", "Events", "Dołącz do spotkań lokalnej społeczności.", 0],
  ["Studio Hours", "Workshops", "Bring your work to a group critique.", 2900],
  ["Mentor Circle", "Workshops", "Pair up for peer feedback.", 2400],
  ["Open House", "Events", "Meet the team at the next open house.", 0],
  ["Design Library", "Reading", "Read essays from guest designers.", 1500],
  ["Print Studio", "Workshops", "Practice weekly print challenges.", 2500],
  ["Community Plus", "Memberships", "Support our community events.", 3900],
  ["Sketch Club", "Workshops", "Draw together at weekly meetups.", 0],
  ["Founders Circle", "Memberships", "Join the monthly studio Q&A.", 4900],
];

const seed = async () => {
  const client = new Client(
    new URL(process.env.DEMO_BASE ?? "http://localhost:3000"),
    "admin",
    new URL(process.env.DEMO_API ?? "http://localhost:8000"),
  );
  for (const host of [client.base, client.api]) {
    if (!["localhost", "127.0.0.1"].includes(host.hostname))
      throw new Error("Commerce demo requires localhost.");
  }
  await client.send(api(CORE_PLUGIN, "/users/sign_in"), {
    body: {
      email: process.env.DEMO_EMAIL ?? "test@test.com",
      password: process.env.DEMO_PASSWORD ?? "Test123!",
      isAdmin: true,
    },
    method: "POST",
  });
  const result = await client.send<{
    providers: string[];
    settings: { enabled: boolean };
  }>(settings);
  const existing = await client.send<{ products: unknown[] }>(products);
  if (result.settings.enabled || existing.products.length)
    throw new Error("Commerce demo requires a new, empty store.");

  const shop = {
    currency: "PLN",
    name: "Community Store",
    timezone: "Europe/Warsaw",
  };
  await client.send(settings, {
    body: { ...shop, enabled: false },
    method: "PUT",
  });
  for (const [name, category, summary, price] of catalog) {
    const { id } = await client.send<{ id: number }>(
      api(CORE_PLUGIN, "/admin/roles/create"),
      {
        body: { name: [{ languageCode: "en", value: name }] },
        method: "POST",
      },
    );
    await client.send(api(CORE_PLUGIN, "/admin/roles/" + id + "/settings"), {
      body: { values: [{ pluginId, key: "sales.enabled", value: true }] },
      method: "PUT",
    });
    const amount = result.providers.length ? price : 0;
    await client.send(products, {
      method: "PUT",
      body: {
        name,
        category,
        revision: 0,
        source: "core:role:" + id,
        status: "active",
        variants: [
          { name: "Monthly", days: 30, amount, summary },
          ...(amount
            ? [{ name: "Season", days: 90, amount: amount * 2, summary }]
            : []),
        ],
      },
    });
  }
  await client.send(settings, {
    body: { ...shop, enabled: true },
    method: "PUT",
  });
  console.log(new URL("/commerce", client.base).href);
};

await seed();
