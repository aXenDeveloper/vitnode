import type { DemoSql } from "./types";

import { api } from "./lib/client";
import { defineDemoModule } from "./types";

const MARKET = api("@vitnode/marketplace", "/market");
const ADMIN = api("@vitnode/marketplace", "/admin");
const SETTINGS = api("@vitnode/commerce", "/admin/settings");

interface Shop {
  id: number;
  ownerId: number;
  name: string;
  listings: number[];
}

interface Setup {
  marker: string;
  shops: Shop[];
  createdStore: boolean;
}

interface Review {
  configured: boolean;
  downloads: boolean;
  sellers: { ownerId: number; name: string }[];
}

const examples = [
  {
    handle: "priya",
    name: "Northstar Studio",
    description: "Navigation and profile tools for active communities.",
    products: [
      {
        name: "Navigation Pro",
        category: "Plugins",
        description: "Organize shortcuts into menus for each member role.",
        amount: 19900,
      },
      {
        name: "Member Cards",
        category: "Plugins",
        description: "Show member details in a compact directory.",
        amount: 0,
      },
    ],
  },
  {
    handle: "leo",
    name: "Baltic Themes",
    description: "Accessible themes inspired by the Baltic coast.",
    products: [
      {
        name: "Aurora Theme",
        category: "Themes",
        description: "A high-contrast color palette with light and dark modes.",
        amount: 8900,
      },
    ],
  },
  {
    handle: "ines",
    name: "Lumen Press",
    description: "Practical guides for community teams.",
    products: [
      {
        name: "Moderation Handbook",
        category: "Guides",
        description: "A checklist for reports, escalations and appeals.",
        amount: 4900,
      },
    ],
  },
];

/** One printable page. All text here is fixed ASCII, so lengths are byte offsets. */
const sample = (name: string, description: string) => {
  const page = [
    "BT /F1 20 Tf 48 745 Td (" + name + ") Tj",
    "/F1 12 Tf 0 -35 Td (" + description + ") Tj",
    "0 -32 Td (VitNode Marketplace sample. No plugin code is included.) Tj ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${page.length} >>\nstream\n${page}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const xref = ["0000000000 65535 f "];
  for (const [i, body] of objects.entries()) {
    xref.push(String(pdf.length).padStart(10, "0") + " 00000 n ");
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  }
  pdf += `xref\n0 6\n${xref.join("\n")}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
  return new File([pdf], name + ".pdf", { type: "application/pdf" });
};

/** Keep a seller and all their records if the demo has been used or changed. */
const removeShop = async (sql: DemoSql, shop: Shop, marker: string) => {
  const [seller] = await sql(
    `select id from marketplace_sellers where id = $1 and "ownerId" = $2 and name = $3
       and ((revision = 2 and note = $4) or (revision = 1 and status = 'pending'))
       and not exists (select 1 from marketplace_splits where "sellerId" = $1)
       and not exists (select 1 from marketplace_payouts where "sellerId" = $1)
       and not exists (select 1 from marketplace_commissions where "sellerId" = $1)
       and not exists (select 1 from marketplace_connect where "sellerId" = $1)
       and not exists (select 1 from marketplace_members where "sellerId" = $1)
     for update`,
    [shop.id, shop.ownerId, shop.name, marker],
  );
  if (!seller) return;
  const items = await sql(
    `select id, "productId", "fileId", revision, source, status, note
       from marketplace_listings where "sellerId" = $1 for update`,
    [shop.id],
  );
  const packages: {
    listingId: number;
    fileId: number;
    editionId: number;
    resourceId: number;
    productId: number;
  }[] = [];
  for (const row of items) {
    const listingId = Number(row.id);
    if (!shop.listings.includes(listingId)) return;
    if (row.status === "pending" && row.revision === 1 && !row.fileId) continue;
    if (row.status === "pending" && row.revision === 2 && row.fileId) {
      packages.push({
        listingId,
        fileId: Number(row.fileId),
        editionId: 0,
        resourceId: 0,
        productId: 0,
      });
      continue;
    }
    if (row.revision !== 3 || row.status !== "approved" || row.note !== marker)
      return;
    const productId = Number(row.productId);
    const [release] = await sql(
      `select r."fileId", r."editionId", d.id as "resourceId"
       from commerce_products p
       join downloads_editions e on p.source = 'downloads:edition:' || e.id::text
       join downloads_resources d on d.id = e."resourceId"
       join downloads_releases r on r."editionId" = e.id
       where p.id = $1 and p."marketplaceSellerId" = $2 and p.revision = 1
         and d."createdBy" = $3 and r.version = '1.0.0' and r.changelog = $4
         and not exists (select 1 from downloads_grants where "editionId" = e.id)
         and not exists (select 1 from downloads_releases where "editionId" = e.id and id <> r.id)
         and not exists (select 1 from downloads_editions where "resourceId" = d.id and id <> e.id)
         and not exists (select 1 from commerce_orders where item->>'productId' = p.id::text)
       for update`,
      [productId, shop.id, shop.ownerId, marker],
    );
    if (!release) return;
    packages.push({
      listingId,
      fileId: Number(release.fileId),
      editionId: Number(release.editionId),
      resourceId: Number(release.resourceId),
      productId,
    });
  }
  for (const file of packages) {
    const [owned] = await sql(
      `select id from core_files where id = $1 and visibility = 'private'
         and folder = 'marketplace' and metadata->>'listingId' = $2 for update`,
      [file.fileId, String(file.listingId)],
    );
    if (!owned) return;
  }
  await sql('delete from marketplace_listings where "sellerId" = $1', [
    shop.id,
  ]);
  for (const file of packages) {
    if (file.productId) {
      await sql('delete from commerce_prices where "productId" = $1', [
        file.productId,
      ]);
      await sql("delete from commerce_products where id = $1", [
        file.productId,
      ]);
      await sql('delete from downloads_releases where "fileId" = $1', [
        file.fileId,
      ]);
      await sql("delete from downloads_editions where id = $1", [
        file.editionId,
      ]);
      await sql("delete from downloads_resources where id = $1", [
        file.resourceId,
      ]);
    }
    // Delete bytes through Core's retryable private storage job after commit.
    await sql(
      `with removed as (delete from core_files where id = $1 returning id, key)
       insert into core_queue ("pluginId",name,payload,"maxAttempts")
       select '@vitnode/core','storage-recovery',jsonb_build_object(
         'action','delete-private','id',id,'key',key,'variants','[]'::jsonb
       ),10 from removed`,
      [file.fileId],
    );
  }
  await sql("delete from marketplace_sellers where id = $1", [shop.id]);
};

export const marketplaceDemo = defineDemoModule<Setup>({
  id: "marketplace",
  description: "Three publishers and four reviewed private PDF samples",
  initialState: () => ({
    marker: "Marketplace demo " + crypto.randomUUID(),
    shops: [],
    createdStore: false,
  }),
  seed: async ({ member, admin, log, save }, state) => {
    const review = await admin.request<Review>(ADMIN + "/review");
    if (!review.ok || !review.data?.downloads) {
      log(
        "Skipping Marketplace. Check staff permissions and the Downloads adapter.",
      );
      return;
    }
    if (!review.data.configured) {
      await admin.send(SETTINGS, {
        method: "PUT",
        body: {
          name: state.marker,
          currency: "PLN",
          timezone: "Europe/Warsaw",
          enabled: false,
        },
      });
      state.createdStore = true;
      await save();
      log(
        "A disabled demo store was created. Enable test orders in Commerce to show offers.",
      );
    }
    for (const example of examples) {
      const owner = member(example.handle);
      if (
        review.data.sellers.some(
          s => s.ownerId === owner.id || s.name === example.name,
        )
      ) {
        log("Skipping existing seller " + example.name);
        continue;
      }
      const { id } = await owner.client.send<{ id: number }>(
        MARKET + "/seller",
        {
          method: "POST",
          body: { name: example.name, description: example.description },
        },
      );
      const shop: Shop = {
        id,
        ownerId: owner.id,
        name: example.name,
        listings: [],
      };
      state.shops.push(shop);
      await save();
      await admin.send(ADMIN + "/verify", {
        method: "POST",
        body: { id, status: "verified", revision: 1, note: state.marker },
      });
      for (const product of example.products) {
        const listing = await owner.client.send<{ id: number }>(
          MARKET + "/listing",
          {
            method: "POST",
            body: { ...product, sellerId: id, days: 365 },
          },
        );
        shop.listings.push(listing.id);
        await save();
        const form = new FormData();
        form.set("id", String(listing.id));
        form.set("sellerId", String(id));
        form.set("version", "1.0.0");
        form.set("changelog", state.marker);
        form.set("file", sample(product.name, product.description));
        const upload = await owner.client.request(MARKET + "/upload", {
          method: "POST",
          form,
        });
        if (!upload.ok) {
          log(
            "Could not stage a demo PDF. Check private storage before approving listings.",
          );
          return;
        }
        await admin.send(ADMIN + "/moderate", {
          method: "POST",
          body: {
            id: listing.id,
            revision: 2,
            status: "approved",
            note: state.marker,
          },
        });
      }
      log(
        example.name +
          " published " +
          String(shop.listings.length) +
          " listings.",
      );
    }
  },
  cleanup: async (_admin, state, log) => {
    if (state.shops.length || state.createdStore)
      log(
        "Marketplace cleanup needs POSTGRES_URL. Modified sellers and purchases are retained.",
      );
  },
  cleanupDatabase: async (sql, state) => {
    if (!state.shops.length && !state.createdStore) return;
    await sql("select id from commerce_store where id = 1 for update");
    for (const shop of state.shops) await removeShop(sql, shop, state.marker);
    if (state.createdStore)
      await sql(
        `delete from commerce_store where id = 1 and name = $1 and enabled = false
         and currency = 'PLN' and timezone = 'Europe/Warsaw'
         and not exists (select 1 from commerce_products)`,
        [state.marker],
      );
  },
});
