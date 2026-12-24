import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";

export type RunCronResult = undefined | { error?: string };

export type RunCron = (id: number) => Promise<RunCronResult>;

export const runCronInBrowser: RunCron = async id => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { params: { id: String(id) } },
      method: "post",
      module: "admin/advanced/cron",
      path: "/{id}",
    });

    return response.ok ? undefined : { error: "Failed to run cron job" };
  } catch {
    return { error: "Failed to run cron job" };
  }
};
