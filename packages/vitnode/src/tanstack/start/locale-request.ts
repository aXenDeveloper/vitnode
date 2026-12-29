import type { RequestServerOptions } from "@tanstack/react-start";
import type { LocaleRouting } from "@vitnode/api/lib/i18n/locale-routing";

import {
  isPageCacheRenderMarker,
  PAGE_CACHE_RENDER_HEADER,
} from "@vitnode/api/page-cache/tags";

import { handleLocaleRequest } from "../i18n/request";
import {
  applyDocumentCacheControl,
  applyDocumentSecurityHeaders,
  applyRedirectCacheControl,
  DOCUMENT_SECURITY_HEADERS,
} from "./document-headers";

type LocaleRequestContext = Pick<
  RequestServerOptions<unknown, unknown>,
  "handlerType" | "next" | "request"
>;

export const runLocaleRequest = async (
  { handlerType, next, request }: LocaleRequestContext,
  localeRouting: LocaleRouting,
  securityHeaders: Record<string, string> = DOCUMENT_SECURITY_HEADERS,
  nonce?: string,
) => {
  if (handlerType !== "router") return await next();

  const { redirect, setCookie } = handleLocaleRequest(request, localeRouting);
  if (redirect) {
    applyRedirectCacheControl(redirect);

    return redirect;
  }

  const result = await next();
  applyDocumentSecurityHeaders(result.response, securityHeaders, nonce);

  // A shared render is stored and served to everybody, so the visitor's own
  // locale cookie and the no-store default are the page cache's to apply -
  // once it knows whether this response may be shared at all.
  if (isPageCacheRenderMarker(request.headers.get(PAGE_CACHE_RENDER_HEADER))) {
    return result;
  }

  if (setCookie) result.response.headers.append("set-cookie", setCookie);
  applyDocumentCacheControl(result.response);

  return result;
};
