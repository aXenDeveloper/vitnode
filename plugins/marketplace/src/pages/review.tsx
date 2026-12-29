import type { z } from "zod";

import {
  DownloadSimpleIcon,
  ListChecksIcon,
  SealCheckIcon,
} from "@phosphor-icons/react/ssr";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import {
  requireAdminPermission,
  useAdminUser,
} from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { defineAdminRoute } from "@vitnode/core/tanstack/plugin-routes";
import { lazy } from "react";

import type { reviewView } from "../api/seller-policy";

import { Editor } from "./editor";
import {
  actions,
  adminKey,
  panel,
  Placeholder,
  plugin,
  RequestFailure,
  Results,
  row,
  small,
  useMoney,
  useText,
} from "./shared";
import { type Listing, Status } from "./workspace";

const VerifyForm = lazy(async () => ({
  default: (await import("./review-forms")).VerifyForm,
}));
const ModerateForm = lazy(async () => ({
  default: (await import("./review-forms")).ModerateForm,
}));
const reviews = (userId: number | null) =>
  queryOptions({
    queryKey: [...adminKey, "review", userId],
    queryFn: async () => {
      const res = await fetcher({
        plugin,
        module: "admin",
        method: "get",
        path: "/review",
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
    enabled: !!userId,
    staleTime: 15000,
  });
export const route = defineAdminRoute<undefined>({
  load: async ({ context: { queryClient, adminAccess } }) => {
    requireAdminPermission(adminAccess, {
      plugin,
      module: "marketplace",
      permission: "can_manage",
    });
    if (adminAccess.status === "granted")
      await queryClient
        .query(reviews(adminAccess.session.user.id))
        .catch(() => undefined);
    return undefined;
  },
  head: ({ t }) => ({ title: t("@vitnode/marketplace.ui.review") }),
});

const fileUrl = (item: Listing) => {
  const path =
    "/api/" +
    plugin +
    "/admin/review/" +
    String(item.id) +
    "/" +
    String(item.revision);
  return process.env.VITNODE_API_URL
    ? new URL(path, process.env.VITNODE_API_URL).href
    : path;
};
const pendingFirst = (a: { status: string }, b: { status: string }) =>
  Number(b.status === "pending") - Number(a.status === "pending");
export const ReviewContent = ({
  data,
}: {
  data: z.output<typeof reviewView>;
}) => {
  const t = useText(),
    money = useMoney();
  const byId = new Map(data.sellers.map(s => [s.id, s.name]));
  return (
    <>
      <PageTitle desc={t("review_intro")} h1={t("review")} />
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{t("sellers")}</h2>
        {!data.sellers.length ? (
          <Placeholder title={t("no_sellers")} />
        ) : (
          <ul className={panel}>
            {data.sellers.toSorted(pendingFirst).map(s => (
              <li className={row} key={s.id}>
                <div className="grid min-w-0 flex-1 basis-64 gap-1">
                  <div className={actions}>
                    <h3 className="font-semibold wrap-anywhere">{s.name}</h3>
                    <Status status={s.status} />
                    <span className={small}>
                      {t("owner")} #{s.ownerId}
                    </span>
                  </div>
                  {s.description && <p className={small}>{s.description}</p>}
                  {s.note && <p className="text-sm wrap-anywhere">{s.note}</p>}
                </div>
                <Editor
                  title={t("review_seller")}
                  subtitle={s.name}
                  icon={<SealCheckIcon aria-hidden weight="duotone" />}
                >
                  {close => <VerifyForm close={close} seller={s} />}
                </Editor>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{t("products")}</h2>
        {!data.configured && <p className={small}>{t("setup_needed")}</p>}
        {!data.listings.length ? (
          <Placeholder title={t("no_products")} />
        ) : (
          <ul className={panel}>
            {data.listings.toSorted(pendingFirst).map(p => (
              <li className={row} key={p.id}>
                <div className="grid min-w-0 flex-1 basis-72 gap-1">
                  <div className={actions}>
                    <h3 className="font-semibold wrap-anywhere">{p.name}</h3>
                    <Status status={p.status} />
                  </div>
                  <p className={small}>
                    {byId.get(p.sellerId)} · {p.category} ·{" "}
                    {money(p.amount, p.currency)} ·{" "}
                    {t("term", { days: p.days })}
                  </p>
                  {p.description && (
                    <p className="text-sm leading-relaxed wrap-anywhere">
                      {p.description}
                    </p>
                  )}
                  {p.source && (
                    <code className="text-xs wrap-anywhere">{p.source}</code>
                  )}
                  {p.fileName && (
                    <p className={small}>
                      {p.fileName} · {p.version} {p.changelog}
                    </p>
                  )}
                  {p.note && <p className="text-sm wrap-anywhere">{p.note}</p>}
                </div>
                <div className={actions}>
                  {p.fileName && (
                    <a
                      className={buttonVariants({ variant: "outline" })}
                      href={fileUrl(p)}
                      download={p.fileName}
                    >
                      <DownloadSimpleIcon aria-hidden weight="duotone" />
                      {t("download")}
                    </a>
                  )}
                  {data.configured && p.status !== "archived" && (
                    <Editor
                      title={t("review_product")}
                      subtitle={p.name}
                      icon={<ListChecksIcon aria-hidden weight="duotone" />}
                    >
                      {close => <ModerateForm item={p} close={close} />}
                    </Editor>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
};
const Review = () => {
  const query = useQuery(reviews(useAdminUser()?.id ?? null));
  return (
    <section className="mx-auto max-w-6xl p-4 sm:p-6">
      <Results query={query}>{data => <ReviewContent data={data} />}</Results>
    </section>
  );
};
export default Review;
