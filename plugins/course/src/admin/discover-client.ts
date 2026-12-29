import { fetcher } from "@vitnode/core/tanstack/fetcher";

import type { DiscoveryAction, Moderation } from "@/discovery";

import { manifest } from "@/manifest.gen";

export async function discover(action: DiscoveryAction): Promise<Moderation> {
  const response = await fetcher({
    plugin: manifest.id,
    module: "admin",
    method: "post",
    path: "/discovery",
    args: { body: action },
  });
  if (response.status !== 200)
    throw new Error("Course catalog update failed", { cause: response.status });
  return await response.json();
}
