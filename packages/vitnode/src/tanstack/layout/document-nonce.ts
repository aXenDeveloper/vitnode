import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

const nonces = new WeakMap<Request, string>();

/** One unpredictable nonce per Start request for the router and the CSP header. */
export const getDocumentNonce = createIsomorphicFn()
  .server(() => {
    const request = getRequest();
    let nonce = nonces.get(request);
    if (!nonce) {
      nonce = btoa(
        String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
      );
      nonces.set(request, nonce);
    }
    return nonce;
  })
  .client(() => undefined);
