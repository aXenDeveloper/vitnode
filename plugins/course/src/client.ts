import { fetcher } from "@vitnode/core/tanstack/fetcher";

import type {
  LearnerAction,
  LearnerState,
  AdminAction,
  AdminState,
} from "./contracts";

import { manifest } from "./manifest.gen";

export async function learn(action: LearnerAction): Promise<LearnerState> {
  const response = await fetcher({
    plugin: manifest.id,
    module: "course",
    method: "post",
    path: "/state",
    args: { body: action },
  });
  if (response.status !== 200)
    throw new Error("Course action failed", { cause: response.status });
  return await response.json();
}
export async function admin(action: AdminAction): Promise<AdminState> {
  const response = await fetcher({
    plugin: manifest.id,
    module: "admin",
    method: "post",
    path: "/state",
    args: { body: action },
  });
  if (response.status !== 200)
    throw new Error("Course management action failed", {
      cause: response.status,
    });
  return await response.json();
}
