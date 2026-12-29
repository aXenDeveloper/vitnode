import { serve, upgradeWebSocket } from "@hono/node-server";
import { OpenAPIHono } from "@hono/zod-openapi";
import { VitNodeAPI } from "@vitnode/api/config";
import { websocketOriginMiddleware } from "@vitnode/api/middlewares/websocket-origin.middleware";
import { handleVitNodeWebSocket } from "@vitnode/api/ws/handle";
import { WebSocketServer } from "ws";

import { vitNodeApiConfig } from "./vitnode.api.config.js";

const app = new OpenAPIHono().basePath("/api");

VitNodeAPI({
  app,
  vitNodeApiConfig,
});

app.get(
  "/ws",
  websocketOriginMiddleware(),
  upgradeWebSocket(handleVitNodeWebSocket()),
);

const server = serve(
  {
    fetch: app.fetch,
    websocket: { server: new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 }) },
    hostname: process.env.HOST,
    port: Number(process.env.PORT ?? 8000),
  },
);

export default server;
