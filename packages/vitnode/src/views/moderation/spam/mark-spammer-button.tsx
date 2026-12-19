import { ProhibitIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { fetcherClient } from "@/lib/fetcher-client";
import { ModerationDialogCard } from "@/views/moderation/moderation-dialog-card";

import { invalidateModcp } from "../modcp/modcp-query";
import {
  ACCOUNT_STATUS_QUERY_KEY,
  WARNINGS_QUERY_ROOT,
} from "../warnings/warnings-api";

type MarkSpammerFailure =
  | "forbidden"
  | "not_found"
  | "protected"
  | "self"
  | "unknown";

const markSpammer = async ({
  hideContent,
  userId,
}: {
  hideContent: boolean;
  userId: number;
}): Promise<
  | { data: { hiddenCount: number; rejectedCount: number }; ok: true }
  | { failure: MarkSpammerFailure; ok: false }
> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { hideContent }, params: { userId } },
      method: "post",
      module: "moderation",
      options: { credentials: "include" },
      path: "/members/{userId}/spammer",
    });
    if (response.status === 202) {
      return { data: await response.json(), ok: true };
    }
    const body = (await response.json().catch(() => null)) as null | {
      error?: unknown;
    };
    const failure =
      body?.error === "self" ||
      body?.error === "protected" ||
      body?.error === "not_found"
        ? body.error
        : response.status === 403
          ? "forbidden"
          : "unknown";

    return { failure, ok: false };
  } catch {
    return { failure: "unknown", ok: false };
  }
};

/**
 * "Mark as spammer" with its confirmation dialog: suspends the member
 * indefinitely, rejects their pending submissions and hides their posts.
 * Render it only for moderators with `warnings.can_manage_sanctions`; the API
 * checks again.
 */
export const MarkSpammerButton = ({
  label,
  name,
  size = "sm",
  userId,
}: {
  /** The button text; defaults to "Mark as spammer". */
  label?: string;
  name: string;
  size?: "default" | "sm";
  userId: number;
}) => {
  const t = useTranslations("core.moderation.spammer");
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const formSchema = z.object({
    hideContent: z.boolean().default(true),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const result = await markSpammer({ ...values, userId });
    if (!result.ok) {
      toast.error(t("error"), { description: t(`errors.${result.failure}`) });

      return;
    }

    toast.success(t("success", { name }), {
      description: t("success_desc", {
        hidden: result.data.hiddenCount,
        rejected: result.data.rejectedCount,
      }),
    });
    setOpen(false);
    await Promise.all([
      invalidateModcp(queryClient),
      queryClient.invalidateQueries({ queryKey: WARNINGS_QUERY_ROOT }),
      queryClient.invalidateQueries({ queryKey: ACCOUNT_STATUS_QUERY_KEY }),
    ]);
  };

  return (
    <>
      <Button
        onClick={() => {
          setOpen(true);
        }}
        size={size}
        variant="destructive"
      >
        <ProhibitIcon aria-hidden="true" weight="duotone" />
        {label ?? t("button")}
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent framed>
          <ModerationDialogCard
            description={t("desc")}
            icon={ProhibitIcon}
            title={t("title", { name })}
          >
            <AutoForm
              className="flex flex-col gap-4"
              fields={[
                {
                  id: "hideContent",
                  component: props => (
                    <AutoFormSwitch
                      {...props}
                      description={t("hide_content_desc")}
                      label={t("hide_content")}
                    />
                  ),
                },
              ]}
              formSchema={formSchema}
              layout={({ hideContent }) => (
                <>
                  {hideContent}
                  <AutoFormSubmitButton
                    className="w-full"
                    variant="destructive"
                  >
                    <ProhibitIcon aria-hidden weight="duotone" />
                    {t("submit")}
                  </AutoFormSubmitButton>
                </>
              )}
              onSubmit={onSubmit}
            />
          </ModerationDialogCard>
        </DialogContent>
      </Dialog>
    </>
  );
};
