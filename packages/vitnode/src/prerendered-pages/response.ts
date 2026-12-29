import { applyDocumentSecurityHeaders } from "../tanstack/start/document-headers";

/** Static service bindings can return immutable headers. Keep the stream and validators. */
export const withPrerenderedHeaders = (
  response: Response,
  headers: Record<string, string>,
): Response => {
  if (
    !response.ok ||
    !response.headers.get("content-type")?.toLowerCase().startsWith("text/html")
  )
    return response;
  const page = new Response(response.body, response);
  applyDocumentSecurityHeaders(page, headers);
  return page;
};
