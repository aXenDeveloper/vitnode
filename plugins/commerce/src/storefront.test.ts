import { expect, it } from "vitest";

import type { Product } from "./schemas";

import { memberQuote } from "./schemas";
import { fold, orderHref, pageNumber, publicTerms } from "./storefront";

const product: Product = {
  id: 8,
  name: "Klub Łódź",
  category: "Społeczność",
  currency: "PLN",
  status: "active",
  revision: 1,
  source: "core:role:98",
  variants: [
    { name: "Secret", amount: null, days: 1 },
    { name: "Season", amount: 1500, days: 90 },
    { name: "Trial", amount: 0, days: 7 },
  ],
};

it("matches Polish names and categories without case or accents", () => {
  expect(fold(product.name)).toContain(fold("  LODZ  "));
  expect(fold(product.category)).toBe("spolecznosc");
  expect(fold("ZAŻÓŁĆ GĘŚLĄ JAŹŃ")).toBe("zazolc gesla jazn");
});

it("limits public terms to available prices in ascending order", () => {
  expect(publicTerms(product, true).map(v => v.amount)).toEqual([0, 1500]);
  expect(publicTerms(product, false)).toEqual([
    { name: "Trial", amount: 0, days: 7, summary: "" },
  ]);
  expect(publicTerms({ ...product, status: "draft" }, true)).toEqual([]);
  expect(publicTerms({ ...product, status: "archived" }, true)).toEqual([]);
});

it("keeps the variant in one URL parameter and bounds page offsets", () => {
  const url = new URL(orderHref(8, "Ł & +"), "https://example.test");
  expect(url.searchParams.get("product")).toBe("8");
  expect(url.searchParams.get("variant")).toBe("Ł & +");
  expect(pageNumber("2")).toBe(2);
  for (const value of ["0", "-1", "1.5", "1e90", "x"])
    expect(pageNumber(value)).toBe(1);
});

it("keeps fulfillment references out of member quotes and receipts", () => {
  const view = memberQuote.parse({
    productId: 8,
    revision: 1,
    name: product.name,
    variant: "Trial",
    days: 7,
    version: 1,
    quantity: 1,
    amount: 0,
    currency: "PLN",
    store: "Shop",
    source: product.source,
    seller: "owner",
    channel: "direct",
  });
  expect(view).not.toHaveProperty("source");
  expect(view).not.toHaveProperty("seller");
  expect(view).not.toHaveProperty("channel");
});
