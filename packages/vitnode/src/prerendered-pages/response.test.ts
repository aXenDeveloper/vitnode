import { expect, it } from "vitest";

import { DOCUMENT_SECURITY_HEADERS } from "../tanstack/start/document-headers";
import { withPrerenderedHeaders } from "./response";

it("keeps the original stream, asset validators and existing policies when supplying missing headers", () => {
  const original = new Response("html", {
    headers: {
      "cache-control": "public",
      "content-type": "text/html",
      etag: '"file"',
      "x-frame-options": "DENY",
    },
  });
  const result = withPrerenderedHeaders(original, DOCUMENT_SECURITY_HEADERS);
  expect(result.body).toBe(original.body);
  expect(result.headers.get("etag")).toBe('"file"');
  expect(result.headers.get("cache-control")).toBe("public");
  expect(result.headers.get("x-frame-options")).toBe("DENY");
  expect(result.headers.get("x-content-type-options")).toBe("nosniff");
  expect(original.headers.has("x-content-type-options")).toBe(false);
});
