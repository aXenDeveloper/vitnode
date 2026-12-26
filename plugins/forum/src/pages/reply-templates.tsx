import {
  ArrowClockwiseIcon,
  CheckIcon,
  NotebookIcon,
  PencilSimpleIcon,
  PlusIcon,
  TextIndentIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { manifest } from "@/manifest.gen";
import {
  REPLY_TEMPLATE_BODY_MAX,
  REPLY_TEMPLATE_LIMIT,
  REPLY_TEMPLATE_TITLE_MAX,
  type ReplyTemplate,
  type ReplyTemplateChange,
} from "@/reply-templates";

const load = async (forumId: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    module: "forum",
    method: "get",
    path: "/forums/{forumId}/reply-templates",
    args: { params: { forumId } },
  });
  if ([401, 403, 404].includes(response.status)) return null;
  if (response.status !== 200) throw new Error("Cannot load reply templates");
  return await response.json();
};

interface ReplyTemplateProps {
  append: (value: string) => boolean;
  forumId: number;
  userId: number;
}

const ReplyTemplates = ({ forumId, userId, append }: ReplyTemplateProps) => {
  const t = useTranslations("@vitnode/forum.topics.templates");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<"new" | null | ReplyTemplate>(null);
  const client = useQueryClient();
  const queryKey = [manifest.id, "reply-templates", userId, forumId];
  const query = useQuery({
    queryKey,
    queryFn: async () => await load(forumId),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const { data } = query;
  const mutation = useMutation({
    mutationFn: async (change: ReplyTemplateChange) => {
      if (!data) return false;
      const response = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "post",
        path: "/forums/{forumId}/reply-templates",
        args: {
          params: { forumId },
          body: { expectedVersion: data.version, change },
        },
      });
      if (response.status !== 200) {
        if ([401, 403, 404, 409].includes(response.status)) {
          setEditing(null);
          await query.refetch();
        }
        toast.error(t("error"), {
          description: t(response.status === 409 ? "conflict" : "failed"),
        });
        return false;
      }
      const next = await response.json();
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, next);
      const title =
        change.action === "delete"
          ? data.items.find(item => item.id === change.id)?.title
          : change.title;
      toast.success(t(`success.${change.action}`), { description: title });
      setEditing(null);
      return true;
    },
  });
  const save = async (change: ReplyTemplateChange) => {
    try {
      return await mutation.mutateAsync(change);
    } catch {
      toast.error(t("error"), { description: t("failed") });
      return false;
    }
  };

  if (query.isError) {
    return (
      <Button
        isLoading={query.isFetching}
        onClick={() => void query.refetch()}
        type="button"
        variant="ghost"
      >
        <ArrowClockwiseIcon aria-hidden />
        {t("retry")}
      </Button>
    );
  }
  if (!data || (!data.canManage && !data.items.length)) return null;

  const busy = mutation.isPending;
  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (busy) return;
        if (next) setEditing(null);
        setOpen(next);
      }}
    >
      <DialogTrigger render={<Button type="button" variant="outline" />}>
        <NotebookIcon aria-hidden weight="duotone" />
        {t("title")}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {editing ? t(editing === "new" ? "create" : "edit") : t("title")}
          </DialogTitle>
          <DialogDescription>
            {t(editing ? "shared" : "hint")}
          </DialogDescription>
        </DialogHeader>
        {editing && data.canManage ? (
          <AutoForm
            fields={[
              {
                id: "title",
                component: props => (
                  <AutoFormInput {...props} label={t("name")} />
                ),
              },
              {
                id: "body",
                component: props => (
                  <AutoFormTextarea {...props} rows={6} label={t("body")} />
                ),
              },
            ]}
            formSchema={z.object({
              title: z
                .string()
                .trim()
                .min(1, t("required"))
                .max(REPLY_TEMPLATE_TITLE_MAX)
                .default(editing === "new" ? "" : editing.title),
              body: z
                .string()
                .trim()
                .min(1, t("required"))
                .max(REPLY_TEMPLATE_BODY_MAX)
                .default(editing === "new" ? "" : editing.body),
            })}
            onSubmit={async values => {
              await save(
                editing === "new"
                  ? { action: "create", ...values }
                  : { action: "update", id: editing.id, ...values },
              );
            }}
            submitButtonProps={{
              children: (
                <>
                  <CheckIcon aria-hidden />
                  {t("save")}
                </>
              ),
            }}
          />
        ) : (
          <div className="flex min-w-0 flex-col gap-3">
            {data.items.length === 0 && (
              <p className="text-muted-foreground text-sm leading-relaxed">
                {t("empty")}
              </p>
            )}
            {data.items.map(item => (
              <article
                key={item.id}
                className="bg-card text-card-foreground flex min-w-0 flex-col gap-3 rounded-xl border p-4"
              >
                <div className="flex flex-col gap-1">
                  <h3 className="font-semibold wrap-anywhere">{item.title}</h3>
                  <p className="text-muted-foreground text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
                    {item.body}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    aria-label={t("insert_named", { title: item.title })}
                    onClick={() => {
                      if (append(item.body)) setOpen(false);
                      else
                        toast.error(t("unavailable"), {
                          description: t("retry_insert"),
                        });
                    }}
                  >
                    <TextIndentIcon aria-hidden />
                    {t("insert")}
                  </Button>
                  {data.canManage && (
                    <div className="ms-auto flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={busy}
                        aria-label={t("edit_named", { title: item.title })}
                        onClick={() => setEditing(item)}
                      >
                        <PencilSimpleIcon aria-hidden weight="duotone" />
                      </Button>
                      <ConfirmActionAlertDialog
                        title={t("delete_named", { title: item.title })}
                        description={t("delete_desc")}
                        textSubmit={t("delete")}
                        icon={<TrashIcon aria-hidden weight="duotone" />}
                        onSubmit={async ({ onClose }) => {
                          if (await save({ action: "delete", id: item.id }))
                            onClose();
                        }}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          aria-label={t("delete_named", { title: item.title })}
                        >
                          <TrashIcon aria-hidden weight="duotone" />
                        </Button>
                      </ConfirmActionAlertDialog>
                    </div>
                  )}
                </div>
              </article>
            ))}
            {data.canManage &&
              (data.items.length < REPLY_TEMPLATE_LIMIT ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setEditing("new")}
                >
                  <PlusIcon aria-hidden />
                  {t("create")}
                </Button>
              ) : (
                <p className="text-sm leading-relaxed">
                  {t("full", { count: REPLY_TEMPLATE_LIMIT })}
                </p>
              ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
export default ReplyTemplates;
