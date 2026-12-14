import { useLocation, useNavigate } from "@tanstack/react-router";
import React from "react";

import { useSessionQuery } from "../auth/session-query";
import { TERMS_ACCEPT_PATH, termsGateTarget } from "./terms-gate";

/**
 * Sends a member with outstanding Terms to the acceptance screen from any
 * main-layout page. The main layout's loader already redirects; this covers
 * pages rendered without the session (the shared page cache), where the
 * session arrives in the browser. Renders nothing.
 */
export const TermsGate = () => {
  const { data } = useSessionQuery();
  const location = useLocation();
  const navigate = useNavigate();
  const target = termsGateTarget(data, {
    hash: location.hash,
    pathname: location.pathname,
    searchStr: location.searchStr,
  });
  const returnTo = target?.returnTo;
  const away = target !== null;

  React.useEffect(() => {
    if (away) {
      void navigate({
        replace: true,
        search: { returnTo },
        to: TERMS_ACCEPT_PATH,
      });
    }
  }, [away, navigate, returnTo]);

  return null;
};
