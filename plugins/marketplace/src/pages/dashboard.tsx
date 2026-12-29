import {
  ArrowUpRightIcon,
  ChartBarIcon,
  PackageIcon,
  PencilSimpleIcon,
  PlusIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";
import { lazy, Suspense } from "react";

import { Balances } from "./balances";
import { Monogram } from "./catalog";
import { Editor } from "./editor";
import { financialOptions } from "./financial-data";
import { ProductList } from "./product-list";
import {
  actions,
  Placeholder,
  plugin,
  profileHref,
  RequestFailure,
  Results,
  shell,
  small,
  useParam,
  useText,
} from "./shared";
import {
  type DashboardData,
  type Seller,
  SellerPicker,
  Status,
} from "./workspace";

const SellerForm = lazy(async () => ({
  default: (await import("./seller-forms")).SellerForm,
}));
const Team = lazy(async () => import("./team"));
const SellerFinance = lazy(async () => import("./seller-finance"));
const mine = (userId: number | null, seller: string) =>
  queryOptions({
    queryKey: [plugin, "mine", userId, seller],
    queryFn: async () => {
      const res = await fetcher({
        plugin,
        module: "market",
        method: "get",
        path: "/mine",
        args: { query: { seller: seller || undefined } },
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
    enabled: !!userId,
    staleTime: 15000,
  });
export const route = defineAuthenticatedRoute<undefined>({
  load: async ({ context: { auth, queryClient } }) => {
    await queryClient.query(mine(auth.user.id, "")).catch(() => undefined);
    return undefined;
  },
  head: ({ t }) => ({
    title: t("@vitnode/marketplace.ui.dashboard"),
    robots: "noindex, nofollow",
  }),
});

const SellerHeader = ({ seller }: { seller: Seller }) => {
  const t = useText();
  const owner = seller.role === "owner";
  return (
    <>
      <section className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
          <Monogram name={seller.name} />
          <div className="grid min-w-0 gap-1">
            <div className={actions}>
              <h2 className="text-xl font-semibold wrap-anywhere">
                {seller.name}
              </h2>
              <Status status={seller.status} />
            </div>
            <p className={small}>
              {t(seller.role)} · {t("seller_id", { id: seller.id })}
            </p>
          </div>
        </div>
        <div className={actions}>
          {seller.status === "verified" && (
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={profileHref(seller.id)}
            >
              <ArrowUpRightIcon aria-hidden />
              {t("public_profile")}
            </HrefLink>
          )}
          {owner && seller.status !== "suspended" && (
            <Editor
              icon={<PencilSimpleIcon aria-hidden weight="duotone" />}
              title={t("edit_profile")}
              subtitle={t("profile_reset")}
            >
              {close => <SellerForm seller={seller} close={close} />}
            </Editor>
          )}
        </div>
      </section>
      {(seller.note || seller.status !== "verified") && (
        <Alert variant={seller.status === "verified" ? "default" : "warning"}>
          <AlertDescription className="wrap-anywhere">
            {seller.note || t("review_pending")}
          </AlertDescription>
        </Alert>
      )}
    </>
  );
};

const SellerWorkspace = ({
  seller,
  data,
  userId,
}: {
  seller: Seller;
  data: DashboardData;
  userId: number | null;
}) => {
  const t = useText();
  const base = "/marketplace/dashboard";
  const requested = useParam("tab");
  const owner = seller.role === "owner";
  const financial = seller.role !== "editor";
  const finance = useQuery(financialOptions(userId, financial ? seller.id : 0));
  const tab =
    requested === "team" && owner
      ? "team"
      : requested === "finance" && financial
        ? "finance"
        : "products";
  return (
    <>
      <SellerHeader seller={seller} />
      {financial && tab === "products" && (
        <Results query={finance}>
          {d => <Balances balances={d.balances} />}
        </Results>
      )}
      <nav
        aria-label={t("dashboard")}
        className="flex flex-wrap items-center gap-1 border-b pb-3"
      >
        {(
          [
            ["products", PackageIcon, true],
            ["team", UsersIcon, owner],
            ["finance", ChartBarIcon, financial],
          ] as const
        ).map(
          ([name, Icon, show]) =>
            show && (
              <HrefLink
                key={name}
                aria-current={tab === name ? "page" : undefined}
                className={buttonVariants({
                  variant: tab === name ? "secondary" : "ghost",
                })}
                href={base + "?seller=" + String(seller.id) + "&tab=" + name}
              >
                <Icon aria-hidden weight="duotone" />
                {t(name)}
              </HrefLink>
            ),
        )}
      </nav>
      <Suspense fallback={<Skeleton className="h-52 w-full" />}>
        {tab === "team" ? (
          <Team members={data.members} seller={seller} />
        ) : tab === "finance" ? (
          <Results query={finance}>
            {d => <SellerFinance data={d} seller={seller} userId={userId} />}
          </Results>
        ) : (
          <ProductList data={data} seller={seller} />
        )}
      </Suspense>
    </>
  );
};

export const DashboardContent = ({
  data,
  userId,
}: {
  data: DashboardData;
  userId: number | null;
}) => {
  const t = useText();
  const seller = data.sellers.find(s => s.id === data.selected);
  const base = "/marketplace/dashboard";
  const register = (
    <Editor
      title={t("register")}
      subtitle={t("registration_help")}
      icon={<PlusIcon aria-hidden />}
      primary={!seller}
    >
      {close => <SellerForm close={close} />}
    </Editor>
  );
  return (
    <>
      <PageTitle
        back={{ href: "/marketplace", label: t("back") }}
        h1={t("dashboard")}
      >
        {seller && data.sellers.length > 1 && (
          <SellerPicker
            sellers={data.sellers}
            selected={seller.id}
            base={base}
          />
        )}
        {seller && !data.sellers.some(s => s.role === "owner") && register}
      </PageTitle>
      {!seller ? (
        <Placeholder
          title={t("start_selling")}
          description={t("registration_help")}
        >
          {register}
        </Placeholder>
      ) : (
        <SellerWorkspace
          key={seller.id}
          seller={seller}
          data={data}
          userId={userId}
        />
      )}
    </>
  );
};
const Dashboard = () => {
  const id = useSessionQuery().data?.user?.id ?? null;
  const seller = useParam("seller");
  const query = useQuery(mine(id, seller));
  return (
    <section className={shell}>
      <Results query={query}>
        {data => <DashboardContent data={data} userId={id} />}
      </Results>
    </section>
  );
};
export default Dashboard;
