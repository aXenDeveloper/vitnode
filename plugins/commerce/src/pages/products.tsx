import { PlusIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormArray } from "@vitnode/core/components/form/fields/array";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormNullableNumber } from "@vitnode/core/components/form/fields/nullable-number";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import { Input } from "@vitnode/core/components/ui/input";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";

import { productSchema } from "../schemas";
import { fold } from "../storefront";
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
    [status, setStatus] = useState(""),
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
  const rows = products.filter(
    p =>
      (!status || p.status === status) &&
      fold([p.name, p.category, t(p.status)].join(" ")).includes(fold(filter)),
  );
  return (
    <section
      aria-busy={query.isFetching}
      className="grid gap-6 p-4 lg:grid-cols-[20rem_minmax(0,1fr)]"
    >
      {query.isRefetchError && (
        <div className="lg:col-span-2">
          <RefreshWarning query={query} />
        </div>
      )}
      <div className="lg:col-span-2">
        <PageTitle desc={t("manage")} h1={nav("products")}>
          <Button onClick={() => select("")}>
            <PlusIcon aria-hidden />
            {t("create")}
          </Button>
        </PageTitle>
      </div>
      <aside className="flex min-w-0 flex-col gap-3">
        <Input
          aria-label={t("filter")}
          onChange={e => setFilter(e.target.value)}
          placeholder={t("filter")}
          value={filter}
        />
        <NativeSelect
          aria-label={t("state")}
          className="w-full"
          onChange={event => setStatus(event.target.value)}
          value={status}
        >
          <option value="">{t("state")}</option>
          {shape.status.options.map(value => (
            <option key={value} value={value}>
              {t(value)}
            </option>
          ))}
        </NativeSelect>
        <p aria-live="polite">{t("results", { total: rows.length })}</p>
        <div className="flex max-h-64 flex-col gap-2 overflow-auto p-1 lg:max-h-[65vh]">
          {rows.map(p => (
            <Button
              aria-pressed={p.source === selected}
              variant={p.source === selected ? "secondary" : "outline"}
              className="h-auto shrink-0 flex-col items-start gap-1 p-3 text-start wrap-anywhere whitespace-normal"
              key={p.source}
              onClick={() => select(p.source)}
              type="button"
            >
              {p.name}
              <span className="text-muted-foreground text-xs">
                {p.category} · {p.currency}
              </span>
              <Badge variant={p.status === "active" ? "info" : "secondary"}>
                {t(p.status)}
              </Badge>
            </Button>
          ))}
        </div>
      </aside>
      <Card className="min-w-0 self-start">
        <CardContent className="space-y-5">
          <h2 className="text-lg font-semibold wrap-anywhere">
            {item?.name ?? t("create")}
          </h2>
          {!item && (
            <p className="text-muted-foreground text-sm">{t("source_help")}</p>
          )}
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
                component: p => (
                  <AutoFormSelect
                    {...p}
                    label={t("state")}
                    labels={shape.status.options.map(value => ({
                      label: t(value),
                      value,
                    }))}
                  />
                ),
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
                        id: "summary",
                        component: f => (
                          <AutoFormInput {...f} label={t("summary")} />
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
                item?.variants ?? [
                  { name: "Standard", days: 30, amount: null },
                ],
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
        </CardContent>
      </Card>
    </section>
  );
};
export default Products;
