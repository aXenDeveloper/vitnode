import type { Product } from "./schemas";

export const pageSize = 9;
export const sorts = ["newest", "name", "price"] as const;
export const prices = ["all", "freeOnly", "paidOnly"] as const;

export const fold = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ł", "l");

export const pageNumber = (input: unknown) => {
  const page = Number(input);
  return Number.isInteger(page) && page > 0 && page <= 100000 ? page : 1;
};

export const publicTerms = (item: Product, paid: boolean) =>
  item.status === "active"
    ? item.variants
        .flatMap(({ name, amount, days, summary }) =>
          amount === null || (!paid && amount > 0)
            ? []
            : [{ name, amount, days, summary: summary ?? "" }],
        )
        .sort((a, b) => a.amount - b.amount || a.days - b.days)
    : [];

export const orderHref = (id: number, variant: string) => {
  const values = new URLSearchParams({ product: String(id), variant });
  return "/commerce/orders?" + values.toString();
};
