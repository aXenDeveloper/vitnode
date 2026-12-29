import { cn } from "cn";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import type { SSOProvider } from "../providers";

import { LastUsedBadge } from "../../last-used-badge";
import { ssoBrandColors } from "../brand";
import { SSOProviderIcon } from "./sso-provider-icon";

export type SSOStartResult = undefined | { message?: string };

export type SSOSelectProvider = (providerId: string) => Promise<SSOStartResult>;

const BRAND_FILL =
  "border-transparent bg-(--sso-brand) text-(--sso-brand-foreground) hover:bg-(--sso-brand-hover)";

const brandStyle = (brandColor: string | undefined) => {
  if (!brandColor) return undefined;

  const { foreground, hover } = ssoBrandColors(brandColor);

  return {
    "--sso-brand": brandColor,
    "--sso-brand-foreground": foreground,
    "--sso-brand-hover": hover,
  } as React.CSSProperties;
};

export const SSOButtonsContent = ({
  lastUsedProviderId,
  onSelectProvider,
  providers,
}: {
  lastUsedProviderId?: string;
  onSelectProvider: SSOSelectProvider;
  providers: readonly SSOProvider[];
}) => {
  const t = useTranslations("core.auth.sso");
  const tErrors = useTranslations("core.global.errors");
  const [pendingId, setPendingId] = useState<null | string>(null);
  const headingId = useId();
  const lastUsedBadgeId = useId();

  if (!providers.length) {
    return null;
  }

  const lastUsed = providers.find(
    provider => provider.id === lastUsedProviderId,
  );
  const ordered = lastUsed
    ? [lastUsed, ...providers.filter(provider => provider !== lastUsed)]
    : providers;

  const failToStart = () => {
    setPendingId(null);
    toast.error(tErrors("title"), {
      description: tErrors("internal_server_error"),
    });
  };

  const selectProvider = async (providerId: string) => {
    setPendingId(providerId);

    try {
      const result = await onSelectProvider(providerId);
      if (result?.message) failToStart();
    } catch {
      failToStart();
    }
  };

  return (
    <div aria-labelledby={headingId} role="group">
      <h2 className="sr-only" id={headingId}>
        {t("heading")}
      </h2>
      <div className="flex flex-wrap gap-2">
        {ordered.map(provider => {
          const isLastUsed = provider === lastUsed;

          return (
            <div
              className={cn(
                "relative flex min-w-0 grow basis-28",
                isLastUsed && "basis-full",
              )}
              key={provider.id}
            >
              <Button
                aria-describedby={isLastUsed ? lastUsedBadgeId : undefined}
                aria-label={t("continue_with", { provider: provider.name })}
                className={cn(
                  "h-10 min-w-0 flex-1 [&_img]:size-4.5 [&_svg]:size-4.5 [&>span[aria-hidden]]:size-4.5",
                  isLastUsed && "h-11",
                  provider.brandColor && BRAND_FILL,
                )}
                disabled={pendingId !== null && pendingId !== provider.id}
                isLoading={pendingId === provider.id}
                onClick={async () => selectProvider(provider.id)}
                style={brandStyle(provider.brandColor)}
                variant={provider.brandColor ? "default" : "outline"}
              >
                <SSOProviderIcon provider={provider} />
                <span className="truncate">{provider.name}</span>
              </Button>
              {isLastUsed ? <LastUsedBadge id={lastUsedBadgeId} /> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};
