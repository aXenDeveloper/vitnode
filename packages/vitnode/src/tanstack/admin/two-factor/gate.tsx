import { useLocation, useNavigate } from "@tanstack/react-router";
import React from "react";

import { useAdminAccess } from "../permissions";
import { adminReturnToFor } from "../return-to";
import { needsAdminTwoFactorSetup } from "../state";
import { ADMIN_TWO_FACTOR_SETUP_PATH } from "./route";

/**
 * Sends an administrator to the two-factor setup screen when it becomes
 * required while the AdminCP is open. `adminLayoutRoute` already redirects on
 * navigation. Renders nothing.
 */
export const AdminTwoFactorGate = () => {
  const isRequired = needsAdminTwoFactorSetup(useAdminAccess());
  const { hash, pathname, searchStr } = useLocation();
  // The location changes before the setup screen replaces this shell.
  const away = isRequired && pathname !== ADMIN_TWO_FACTOR_SETUP_PATH;
  const navigate = useNavigate();
  const returnTo = adminReturnToFor({ hash, pathname, searchStr });

  React.useEffect(() => {
    if (away) {
      void navigate({
        replace: true,
        search: { returnTo },
        to: ADMIN_TWO_FACTOR_SETUP_PATH,
      });
    }
  }, [away, navigate, returnTo]);

  return null;
};
