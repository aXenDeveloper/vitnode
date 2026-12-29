import { useSuspenseQuery } from "@tanstack/react-query";

import { CookiesForm } from "@/views/admin/views/core/system/cookies/cookies-form";
import { adminCookieConsentQueryOptions } from "@/views/admin/views/core/system/cookies/cookies-query";

import type { AdminCookiesRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { ADMIN_COOKIES_NAMESPACES } from "./route";

/** AdminCP → System → Cookies & privacy. */
export const AdminCookiesRouteContent = ({
  canManage,
  description,
  title,
}: AdminCookiesRouteData) => {
  const { data } = useSuspenseQuery(adminCookieConsentQueryOptions());

  return (
    <RouteMessages namespaces={ADMIN_COOKIES_NAMESPACES}>
      <div className="flex flex-col gap-6 px-4 pt-6 sm:px-6">
        <CookiesForm
          canManage={canManage}
          data={data}
          description={description}
          title={title}
        />
      </div>
    </RouteMessages>
  );
};
