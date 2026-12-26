import { definePluginRoutes } from "@vitnode/core/routing";

import { adminRoutes } from "./admin/routes";
import { docsRoutes } from "./public/routes";

export const createRoutes = (baseUrl: string) =>
  definePluginRoutes([...adminRoutes, ...docsRoutes(baseUrl)]);

export const routes = createRoutes("/docs");
