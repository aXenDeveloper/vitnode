import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";

export const manifest = {
  author: null,
  description: "A small shop with a payment provider of its own.",
  icon: null,
  id: "local-payments",
  license: null,
  title: "Local payments",
  updates: null,
  version: "1.0.0",
} as const;

export const { buildModule, buildRoute } = bindApiPlugin(manifest);
