import { queryOptions } from "@tanstack/react-query";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { plugin, RequestFailure } from "./shared";

export const catalogOptions = (userId: number | null) =>
  queryOptions({
    queryKey: [plugin, "catalog", userId],
    queryFn: async () => {
      const res = await fetcher({
        plugin,
        module: "catalog",
        method: "get",
        path: "/",
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
    staleTime: 0,
  });

export const resourceOptions = (id: number, userId: number | null) =>
  queryOptions({
    queryKey: [plugin, "resource", id, userId],
    queryFn: async () => {
      if (!Number.isSafeInteger(id) || id < 1) throw new RequestFailure(404);
      const res = await fetcher({
        plugin,
        module: "catalog",
        method: "get",
        path: "/{id}",
        args: { params: { id: String(id) } },
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
    staleTime: 0,
  });

export const libraryOptions = (userId: number | null) =>
  queryOptions({
    queryKey: [plugin, "library", userId],
    queryFn: async () => {
      const res = await fetcher({
        plugin,
        module: "catalog",
        method: "get",
        path: "/library",
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
    staleTime: 0,
    enabled: userId !== null,
  });
