import { useMutation, useQueryClient } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";
import { NewspaperIcon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { ItemMedia } from "@/components/ui/item";
import { Switch } from "@/components/ui/switch";
import { fetcherClient } from "@/lib/fetcher-client";
import { invalidateSession } from "@/tanstack/auth/session-query";

const saveNewsletter = async (newsletter: boolean): Promise<void> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { body: { newsletter } },
    method: "put",
    module: "users",
    options: { credentials: "include" },
    path: "/me/newsletter",
  });
  if (!response.ok) {
    throw new Error(`Saving the newsletter answered ${response.status}.`);
  }
};

/**
 * The member's newsletter opt-in, with what it means: newsletters stop,
 * account notices do not.
 */
export const NewsletterCard = ({ subscribed }: { subscribed: boolean }) => {
  const t = useTranslations("core.auth.settings.newsletter");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const id = React.useId();
  const mutation = useMutation({
    mutationFn: saveNewsletter,
    onError: () => {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });
    },
    onSettled: async () => {
      await invalidateSession(queryClient);
    },
    onSuccess: (_, newsletter) => {
      toast.success(newsletter ? t("on_toast") : t("off_toast"), {
        description: newsletter ? t("on_toast_desc") : t("off_toast_desc"),
      });
    },
  });
  const checked = mutation.isPending ? mutation.variables : subscribed;

  return (
    <Frame>
      <FrameHeader>
        <FrameTitle render={<h2 />}>{t("title")}</FrameTitle>
      </FrameHeader>
      <FramePanel render={<ul />}>
        <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5">
          <ItemMedia aria-hidden variant="tile">
            <NewspaperIcon />
          </ItemMedia>
          <div className="flex min-w-48 flex-1 flex-col gap-0.5">
            <label
              className="text-foreground w-fit cursor-pointer text-sm font-medium"
              htmlFor={id}
            >
              {t("label")}
            </label>
            <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
              {t("desc")}
            </p>
          </div>
          <div className="ms-auto flex shrink-0 items-center">
            <Switch
              checked={checked}
              disabled={mutation.isPending}
              id={id}
              onCheckedChange={value => {
                mutation.mutate(value);
              }}
            />
          </div>
        </li>
      </FramePanel>
    </Frame>
  );
};
