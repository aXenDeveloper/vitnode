import { OpenAPIHono } from "@hono/zod-openapi";
import { websocketOriginMiddleware } from "@vitnode/api/middlewares/websocket-origin.middleware";
import { VitNodeAPI } from "@vitnode/api/config";
import { handleVitNodeWebSocket } from "@vitnode/api/ws/handle";
import { upgradeWebSocket, websocket } from "@hono/bun";

import { vitNodeApiConfig } from "./vitnode.api.config.js";

const app = new OpenAPIHono().basePath("/api");

VitNodeAPI({
  app,
  vitNodeApiConfig,
});

// VitNode's shared WebSocket at `/api/ws`, upgraded by Bun itself. The
// handshake passes the Origin check and the API's middleware first, so the
// session cookie decides the user. Pass the web app's origin when it is not
// `VITNODE_WEB_URL`.
app.get(
  "/ws",
  websocketOriginMiddleware(),
  upgradeWebSocket(handleVitNodeWebSocket()),
);

// Bun serves this object: `bun --watch src/index.ts` in development (`vitnode
// dev`), `bun src/index.ts` in production (`vitnode start`). Bun pings idle
// sockets and drops dead ones itself.
export default {
  fetch: app.fetch,
  hostname: process.env.HOST,
  // Bun closes a connection after 10 s without a byte either way by default,
  // which would cut an AI route's stream while the model is still thinking.
  idleTimeout: 120,
  port: Number(process.env.PORT ?? 8000),
  // Bun buffers a frame before anyone can check it, 16 MB by default. Live
  // editing sends the largest ones, just under 3 MB.
  websocket: { ...websocket, maxPayloadLength: 4 * 1024 * 1024 },
};
