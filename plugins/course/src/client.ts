import { fetcher } from "@vitnode/core/tanstack/fetcher";

import type {
  LearnerAction,
  LearnerState,
  AdminAction,
  AdminState,
} from "./contracts";

import { estimateDeadline } from "./clock";
import { manifest } from "./manifest.gen";

export async function learn(action: LearnerAction): Promise<LearnerState> {
  const start = performance.now();
  const response = await fetcher({
    plugin: manifest.id,
    module: "course",
    method: "post",
    path: "/state",
    args: { body: action },
  });
  if (response.status !== 200)
    throw new Error("Course action failed", { cause: response.status });
  const state: LearnerState = await response.json();
  if (typeof window !== "undefined" && state.active?.deadline) {
    state.localDeadline = estimateDeadline(
      state.active.deadline,
      state.now,
      start,
      performance.now(),
      state.processingMs ?? 0,
    );
  }
  return state;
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

/** Course management using the ordinary member session, never an AdminCP fallback. */
export async function instructor(action: AdminAction): Promise<AdminState> {
  const response = await fetcher({
    plugin: manifest.id,
    module: "instructor",
    method: "post",
    path: "/state",
    args: { body: action },
  });
  if (response.status !== 200)
    throw new Error("Course teaching action failed", {
      cause: response.status,
    });
  return await response.json();
}
