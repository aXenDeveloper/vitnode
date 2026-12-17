import { cn } from "cn";

import type { SSOProvider } from "../../sso/providers";

import { SSOProviderIcon } from "../../sso/buttons/sso-provider-icon";
import { ssoIcon } from "../../sso/icons";

export const SsoProviderMark = ({
  heading = false,
  provider,
}: {
  heading?: boolean;
  provider: SSOProvider;
}) => (
  <div
    aria-hidden="true"
    className={cn(
      "text-foreground flex size-10 shrink-0 items-center justify-center font-semibold",
      heading
        ? "text-2xl [&_img]:size-10 [&_svg]:size-10 [&>span]:size-10"
        : "bg-muted/60 ring-foreground/10 rounded-md text-sm ring-1 [&_img]:size-5 [&_svg]:size-5 [&>span]:size-5",
    )}
  >
    {provider.icon || ssoIcon(provider.id) ? (
      <SSOProviderIcon provider={provider} />
    ) : (
      provider.name.charAt(0).toUpperCase()
    )}
  </div>
);
