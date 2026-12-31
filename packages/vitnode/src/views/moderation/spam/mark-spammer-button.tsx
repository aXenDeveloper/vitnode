import { ProhibitIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { fetcherClient } from "@/lib/fetcher-client";
import { ModerationDialogCard } from "@/views/moderation/moderation-dialog-card";

import { invalidateModcp } from "../modcp/modcp-query";
import { invalidateStanding } from "../warnings/warnings-api";

type MarkSpammerFailure =
  | "forbidden"
  | "not_found"
  | "protected"
  | "self"
  | "unknown";

const markSpammer = async ({
  hideContent,
  rejectPending,
  staffNote,
  userId,
}: {
  hideContent: boolean;
  rejectPending: boolean;
  staffNote: string;
  userId: number;
}): Promise<
  | { data: { hiddenCount: number; rejectedCount: number }; ok: true }
  | { failure: MarkSpammerFailure; ok: false }
> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: {
        body: { hideContent, rejectPending, staffNote },
        params: { userId },
      },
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
  const review = useTranslations("core.moderation.spam_review");
  const preview = useQuery({
    queryKey: ["moderation", "spam-review", userId],
    enabled: open,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const response = await fetcherClient({
        plugin: manifest.id,
        method: "get",
        module: "moderation",
        path: "/members/{id}/spam-review",
        args: { params: { id: userId } },
        options: { credentials: "include" },
      });
      if (response.status !== 200) throw new Error("Spam review failed");

      return await response.json();
    },
  });
  const summary = preview.data;
  const formSchema = z.object({
    rejectPending: z.boolean().default(false),
    staffNote: z.string().trim().max(1000).default(""),
    hideContent: z.boolean().default(false),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const result = await markSpammer({
      userId,
      hideContent: values.hideContent ?? false,
      rejectPending: values.rejectPending ?? false,
      staffNote: values.staffNote ?? "",
    });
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
      invalidateStanding(queryClient),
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
            <div className="max-h-[55dvh] space-y-4 overflow-y-auto text-sm">
              {preview.isError ? (
                <p role="alert">{review("error")}</p>
              ) : preview.isLoading || !summary ? (
                <p role="status">{review("loading")}</p>
              ) : summary.active ? (
                <p role="status">{review("active")}</p>
              ) : (
                <>
                  <dl className="grid grid-cols-3 gap-2">
                    {(["published", "pending", "filtered"] as const).map(
                      key => (
                        <div key={key} className="bg-muted rounded-lg p-2">
                          <dt className="text-muted-foreground text-xs">
                            {review(key)}
                          </dt>
                          <dd className="text-xl font-medium tabular-nums">
                            {summary[key]}
                          </dd>
                        </div>
                      ),
                    )}
                  </dl>
                  <ul className="list-inside list-disc">
                    {(["burst", "duplicate", "links"] as const).map(key =>
                      summary[key] ? <li key={key}>{review(key)}</li> : null,
                    )}
                  </ul>
                  <p className="text-muted-foreground text-xs">
                    {review("hint")}
                  </p>
                  <AutoForm
                    className="flex flex-col gap-4"
                    fields={[
                      {
                        id: "staffNote",
                        component: props => (
                          <AutoFormTextarea
                            {...props}
                            label={review("reason")}
                            maxLength={1000}
                            rows={2}
                          />
                        ),
                      },
                      {
                        id: "rejectPending",
                        component: props => (
                          <AutoFormSwitch
                            {...props}
                            label={review("reject")}
                            description={review("warning")}
                          />
                        ),
                      },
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
                    layout={({ hideContent, rejectPending, staffNote }) => (
                      <>
                        {staffNote}
                        {rejectPending}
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
                </>
              )}
            </div>
          </ModerationDialogCard>
        </DialogContent>
      </Dialog>
    </>
  );
};
