import { PlusIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormArray } from "@vitnode/core/components/form/fields/array";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormNullableNumber } from "@vitnode/core/components/form/fields/nullable-number";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";

import { productSchema } from "../schemas";
import {
  check,
  plugin,
  RefreshWarning,
  SaveLabel,
  useNav,
  useRefresh,
  useText,
  Waiting,
} from "./shared";

const Products = () => {
  const nav = useNav(),
    refresh = useRefresh(),
    t = useText();
  const source = useLocation({
    select: l => {
      const params = new URLSearchParams(l.searchStr);
      const role = params.get("role");
      const value = role ? "core:role:" + role : params.get("source");
      return productSchema.shape.source.safeParse(value).data ?? "";
    },
  });
  const [filter, setFilter] = useState(""),
    [selected, select] = useState(source);
  const query = useQuery({
    queryKey: [plugin, "products"],
    queryFn: async () =>
      check(
        await fetcher({
          plugin,
          module: "admin",
          method: "get",
          path: "/products",
        }),
      ),
  });
  if (!query.data || query.error?.message === "403")
    return <Waiting query={query} />;
  const { products, history } = query.data;
  const item = products.find(p => p.source === selected);
  const { shape } = productSchema;
  return (
    <section
      aria-busy={query.isFetching}
      className="grid gap-6 p-4 lg:grid-cols-[18rem_1fr]"
    >
      {query.isRefetchError && (
        <div className="lg:col-span-2">
          <RefreshWarning query={query} />
        </div>
      )}
      <aside className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold">{nav("products")}</h1>
        <Button onClick={() => select("")}>
          <PlusIcon aria-hidden />
          {t("create")}
        </Button>
        <Input
          aria-label={t("filter")}
          onChange={e => setFilter(e.target.value)}
          placeholder={t("filter")}
          value={filter}
        />
        {products
          .filter(p =>
            [p.name, p.category, p.status, p.source]
              .join(" ")
              .toLowerCase()
              .includes(filter.toLowerCase()),
          )
          .map(p => (
            <Button
              aria-pressed={p.source === selected}
              variant={p.source === selected ? "secondary" : "outline"}
              className="h-auto flex-col items-start gap-1 p-3 text-start whitespace-normal"
              key={p.source}
              onClick={() => select(p.source)}
              type="button"
            >
              {p.name}
              <small className="text-muted-foreground block">
                {p.category} · {p.status} · {p.currency}
              </small>
            </Button>
          ))}
      </aside>
      <div className="max-w-3xl space-y-5">
        <AutoForm
          fields={[
            {
              id: "name",
              component: p => <AutoFormInput {...p} label={t("product")} />,
            },
            {
              id: "category",
              component: p => <AutoFormInput {...p} label={t("category")} />,
            },
            {
              id: "source",
              component: p => (
                <AutoFormInput {...p} label={t("source")} readOnly={!!item} />
              ),
            },
            {
              id: "status",
              component: p => <AutoFormSelect {...p} label={t("state")} />,
            },
            {
              id: "variants",
              component: p => (
                <AutoFormArray
                  {...p}
                  addButtonLabel={t("add")}
                  fields={[
                    {
                      id: "name",
                      component: f => (
                        <AutoFormInput {...f} label={t("variant")} />
                      ),
                    },
                    {
                      id: "days",
                      component: f => (
                        <AutoFormNumber {...f} label={t("days")} />
                      ),
                    },
                    {
                      id: "amount",
                      component: f => (
                        <AutoFormNullableNumber
                          {...f}
                          label={t("price")}
                          toggleLabel={t("absent")}
                        />
                      ),
                    },
                  ]}
                  label={t("variants")}
                  minItems={1}
                />
              ),
            },
          ]}
          formSchema={productSchema.extend({
            name: shape.name.default(item?.name ?? ""),
            category: shape.category.default(item?.category ?? ""),
            source: shape.source.default(item?.source ?? selected),
            status: shape.status.default(item?.status ?? "draft"),
            variants: shape.variants.default(
              item?.variants ?? [{ name: "Standard", days: 30, amount: null }],
            ),
          })}
          key={selected + String(item?.revision)}
          onSubmit={async values => {
            const saved = await fetcher({
              plugin,
              module: "admin",
              path: "/products",
              method: "put",
              args: { body: { ...values, revision: item?.revision ?? 0 } },
            })
              .then(res => res.ok)
              .catch(() => false);
            await refresh(saved);
            if (saved) select(values.source);
          }}
          submitButtonProps={{
            children: <SaveLabel />,
            disabled: query.isRefetchError,
          }}
        />
        {item && (
          <details>
            <summary>{t("history")}</summary>
            {history
              .filter(h => h.productId === item.id)
              .map(h => (
                <p key={h.variant + h.start}>
                  {h.variant} · {h.amount / 100} {h.currency} · {h.start} –{" "}
                  {h.end ?? "…"}
                </p>
              ))}
          </details>
        )}
      </div>
    </section>
  );
};
export default Products;
