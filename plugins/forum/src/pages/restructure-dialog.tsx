import {
  ArrowClockwiseIcon,
  ArrowsMergeIcon,
  ArrowsSplitIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  AutoForm,
  AutoFormSubmitButton,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { manifest } from "@/manifest.gen";

import { topicHref } from "./forum-links";
import { forumQueryKeys, invalidateForumTopics } from "./forum-queries";

type Selection =
  | { action: "merge"; destinationId: number }
  | { action: "split"; title: string; introduction: string; roots: number[] };
interface Props {
  topicId: number;
  action: Selection["action"];
  close: () => void;
}

const destinationId = (value: string) => {
  const raw = value.trim();
  if (/^\d+$/u.test(raw)) return Number(raw);
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return 0;
    return Number(
      /\/forum\/topics\/(\d+)(?:-|\/|$)/u.exec(url.pathname)?.[1] ?? 0,
    );
  } catch {
    return 0;
  }
};

const ReorganizeForm = ({ topicId, action, close }: Props) => {
  const t = useTranslations("@vitnode/forum.topics.restructure");
  const userId = useSessionQuery().data?.user?.id;
  const [roots, setRoots] = useState<number[]>([]);
  const client = useQueryClient();
  const router = useRouter();
  const preview = useQuery({
    queryKey: [manifest.id, "restructure", topicId, userId],
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/topics/{id}/restructure",
        args: { params: { id: topicId } },
      });
      if (res.status !== 200) return { error: res.status } as const;
      return { data: await res.json() };
    },
  });
  if (preview.isPending) return <FormFieldsPendingSkeleton rows={2} />;
  if (preview.isError || !preview.data.data) {
    const status = preview.data?.error;
    return (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t(
            status === 403
              ? "denied"
              : status === 409
                ? "unavailable"
                : "failed",
          )}
        </p>
        {status !== 403 ? (
          <Button
            variant="outline"
            type="button"
            isLoading={preview.isFetching}
            onClick={() => {
              void preview.refetch();
            }}
          >
            <ArrowClockwiseIcon aria-hidden />
            {t("retry")}
          </Button>
        ) : null}
      </div>
    );
  }
  const { branches, expected } = preview.data.data;
  const save = async (change: Selection) => {
    const res = await fetcher({
      plugin: manifest.id,
      method: "post",
      module: "forum",
      path: "/topics/{id}/restructure",
      args: { params: { id: topicId }, body: { ...change, expected } },
    });
    if (res.status !== 200) {
      toast.error(t("error"), {
        description: t(
          res.status === 403
            ? "denied"
            : res.status === 409
              ? "conflict"
              : res.status === 404
                ? "missing"
                : "failed",
        ),
      });
      return;
    }
    const result = await res.json();
    close();
    await Promise.all([
      invalidateForumTopics(client),
      ...[topicId, result.destinationId].map(
        async id =>
          await client.invalidateQueries({
            queryKey: forumQueryKeys.thread(id),
          }),
      ),
    ]);
    await router.navigate({ href: topicHref(String(result.destinationId)) });
    toast.success(t(action === "merge" ? "merged" : "split_done"), {
      description: t("moved", { count: result.count }),
    });
  };
  const cancel = (
    <Button type="button" variant="ghost" onClick={close}>
      {t("cancel")}
    </Button>
  );
  if (action === "merge")
    return (
      <AutoForm
        fields={[
          {
            id: "target",
            component: props => (
              <AutoFormInput label={t("destination")} {...props} />
            ),
          },
        ]}
        formSchema={z.object({
          target: z
            .string()
            .trim()
            .min(1)
            .refine(raw => {
              const id = destinationId(raw);
              return id > 0 && id <= 2147483647 && id !== topicId;
            }, t("target_error")),
        })}
        layout={fields => (
          <div className="flex flex-col gap-5">
            {fields.target}
            <DialogFooter>
              {cancel}
              <AutoFormSubmitButton>
                <ArrowsMergeIcon aria-hidden weight="duotone" />
                {t("merge_count", { count: expected.length })}
              </AutoFormSubmitButton>
            </DialogFooter>
          </div>
        )}
        onSubmit={async ({ target }) =>
          await save({ action, destinationId: destinationId(target) })
        }
      />
    );
  return (
    <AutoForm
      fields={[
        {
          id: "title",
          component: props => <AutoFormInput label={t("title")} {...props} />,
        },
        {
          id: "introduction",
          component: props => (
            <AutoFormTextarea label={t("introduction")} {...props} />
          ),
        },
      ]}
      formSchema={z.object({
        title: z.string().trim().min(3).max(200),
        introduction: z.string().trim().min(1).max(1000),
      })}
      layout={fields => (
        <div className="flex flex-col gap-4">
          {fields.title}
          {fields.introduction}
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-medium">
              {t("branches")}
            </legend>
            <Card size="sm">
              <CardPanel className="max-h-56 overflow-y-auto overscroll-contain">
                {branches.map(({ id, count, excerpt }) => (
                  <label
                    key={id}
                    className="hover:bg-muted/50 has-checked:bg-primary/5 flex min-h-11 shrink-0 cursor-pointer items-start gap-3 p-3 text-sm leading-relaxed"
                  >
                    <Checkbox
                      className="mt-1 shrink-0"
                      checked={roots.includes(id)}
                      onCheckedChange={checked => {
                        setRoots(old =>
                          checked
                            ? [...old, id]
                            : old.filter(value => value !== id),
                        );
                      }}
                    />
                    <span className="min-w-0 wrap-anywhere">
                      <span className="text-muted-foreground block">
                        {t("branch", { id, count })}
                      </span>
                      {excerpt}
                    </span>
                  </label>
                ))}
              </CardPanel>
            </Card>
          </fieldset>
          <DialogFooter>
            {cancel}
            <AutoFormSubmitButton disabled={!roots.length}>
              <ArrowsSplitIcon aria-hidden weight="duotone" />
              {t("split")}
            </AutoFormSubmitButton>
          </DialogFooter>
        </div>
      )}
      onSubmit={async values => await save({ action, ...values, roots })}
    />
  );
};

const RestructureDialog = (props: Props) => {
  const t = useTranslations("@vitnode/forum.topics.restructure");
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) props.close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(props.action)}</DialogTitle>
          <DialogDescription>
            {t(props.action === "merge" ? "merge_desc" : "split_desc")}
          </DialogDescription>
        </DialogHeader>
        <ReorganizeForm {...props} />
      </DialogContent>
    </Dialog>
  );
};

export default RestructureDialog;
