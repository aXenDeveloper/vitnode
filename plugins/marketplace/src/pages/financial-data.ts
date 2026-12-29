import { queryOptions } from "@tanstack/react-query";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { adminKey, plugin, RequestFailure } from "./shared";
const readFinance = async (sellerId: number, staff: boolean) => {
  const args = { query: { sellerId: String(sellerId) } };
  const res = staff
    ? await fetcher({
        plugin,
        module: "admin",
        method: "get",
        path: "/finance",
        args,
      })
    : await fetcher({
        plugin,
        module: "market",
        method: "get",
        path: "/finance",
        args,
      });
  if (res.status !== 200) throw new RequestFailure(res.status);
  return res.json();
};
export type Finance = Awaited<ReturnType<typeof readFinance>>;
export type Dispute = Finance["disputes"][number];
export const financialOptions = (
  userId: number | null,
  sellerId: number,
  staff = false,
) =>
  queryOptions({
    queryKey: [...(staff ? adminKey : [plugin]), "finance", userId, sellerId],
    queryFn: async () => readFinance(sellerId, staff),
    enabled: !!userId && sellerId > 0,
    staleTime: 15000,
  });
