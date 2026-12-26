import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { toast } from "sonner";

import type { Finance } from "./financial-data";
import type { Seller } from "./workspace";

import { FinanceContent } from "./finance";
import {
  actions,
  panel,
  plugin,
  RequestFailure,
  Results,
  row,
  small,
  useText,
} from "./shared";

const SellerFinance = ({
  seller,
  userId,
  data,
}: {
  seller: Seller;
  userId: number | null;
  data: Finance;
}) => {
  const t = useText();
  const sellerId = seller.id;
  const query = useQuery({
    queryKey: [plugin, "connect", userId, sellerId],
    queryFn: async () => {
      const res = await fetcher({
        plugin,
        module: "market",
        method: "get",
        path: "/connect",
        args: { query: { sellerId: String(sellerId) } },
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
  });
  const connect = useMutation({
    mutationFn: async (action: "link" | "refresh") => {
      const res = await fetcher({
        plugin,
        module: "market",
        method: "post",
        path: "/connect",
        args: { body: { sellerId, action } },
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      const { url } = await res.json();
      if (url && new URL(url).origin !== "https://connect.stripe.com")
        throw new RequestFailure(502);
      return url;
    },
    onSuccess: async url => {
      if (url) {
        window.location.assign(url);
        return;
      }
      await query.refetch();
      toast.success(t("synced"), { description: seller.name });
    },
    onError: () =>
      toast.error(t("stripe_error"), { description: t("stripe_retry") }),
  });
  const owner = seller.role === "owner" && seller.status === "verified";
  return (
    <>
      <Results query={query}>
        {status => (
          <section className={panel}>
            <div className={row}>
              <div className="grid min-w-0 flex-1 basis-64 gap-2">
                <div className={actions}>
                  <h2 className="text-lg font-semibold">Stripe Connect</h2>
                  <Badge variant={status.ready ? "success" : "secondary"}>
                    {t(
                      status.ready
                        ? "connected"
                        : status.linked
                          ? "incomplete"
                          : "unlinked",
                    )}
                  </Badge>
                </div>
                <p className={small}>
                  {t(
                    !status.configured
                      ? "unconfigured"
                      : status.ready
                        ? "automatic"
                        : owner
                          ? "stripe_help"
                          : "owner_only",
                  )}
                </p>
                {status.linked && (
                  <div className={actions}>
                    {(
                      [
                        "detailsSubmitted",
                        "chargesEnabled",
                        "payoutsEnabled",
                      ] as const
                    ).map(key => (
                      <Badge
                        key={key}
                        variant={status[key] ? "success" : "warning"}
                      >
                        {t(key)} · {t(status[key] ? "enabled" : "incomplete")}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              {owner && status.configured && (
                <div className={actions}>
                  {!status.ready && (
                    <Button
                      disabled={connect.isPending}
                      isLoading={
                        connect.isPending && connect.variables === "link"
                      }
                      onClick={() => connect.mutate("link")}
                    >
                      <ArrowSquareOutIcon aria-hidden weight="duotone" />
                      {t("connect")}
                    </Button>
                  )}
                  {status.linked && (
                    <Button
                      variant="outline"
                      disabled={connect.isPending}
                      isLoading={
                        connect.isPending && connect.variables === "refresh"
                      }
                      onClick={() => connect.mutate("refresh")}
                    >
                      <ArrowClockwiseIcon aria-hidden />
                      {t("refresh")}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </Results>
      <FinanceContent
        data={data}
        sellerId={sellerId}
        staff={false}
        canRequest={seller.status === "verified"}
      />
    </>
  );
};
export default SellerFinance;
