import { useLocation, useNavigate } from "@tanstack/react-router";
import React from "react";

import { useSessionQuery } from "../auth/session-query";
import { termsGateTarget } from "./terms-gate";

/**
 * Sends a member with outstanding Terms to the acceptance screen, and one who
 * must still set up two-factor sign-in to its screen, from any main-layout
 * page. The main layout's loader already redirects; this covers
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
  const returnTo = target?.search.returnTo;
  const to = target?.to;

  React.useEffect(() => {
    if (to) {
      void navigate({ replace: true, search: { returnTo }, to });
    }
  }, [navigate, returnTo, to]);

  return null;
};
