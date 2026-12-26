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
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@vitnode/core/components/ui/drawer";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from "@vitnode/core/components/ui/empty";
import { useIsMobile } from "@vitnode/core/hooks/use-mobile";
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

type Editing = "new" | ReplyTemplate;
type Save = (change: ReplyTemplateChange) => Promise<boolean>;

const TemplateEditor = ({
  editing,
  save,
}: {
  editing: Editing;
  save: Save;
}) => {
  const t = useTranslations("@vitnode/forum.topics.templates");
  return (
    <AutoForm
      fields={[
        {
          id: "title",
          component: props => <AutoFormInput {...props} label={t("name")} />,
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
  );
};

const TemplateList = ({
  items,
  canManage,
  busy,
  insert,
  edit,
  save,
}: {
  items: ReplyTemplate[];
  canManage: boolean;
  busy: boolean;
  insert: (text: string) => void;
  edit: (item: Editing) => void;
  save: Save;
}) => {
  const t = useTranslations("@vitnode/forum.topics.templates");
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {items.length === 0 && (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("empty")}
        </p>
      )}
      {items.map(item => (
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
              onClick={() => insert(item.body)}
            >
              <TextIndentIcon aria-hidden />
              {t("insert")}
            </Button>
            {canManage && (
              <div className="ms-auto flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={busy}
                  aria-label={t("edit_named", { title: item.title })}
                  onClick={() => edit(item)}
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
      {canManage &&
        (items.length < REPLY_TEMPLATE_LIMIT ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => edit("new")}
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
  );
};

const TemplatePicker = ({
  children,
  open,
  onOpenChange,
  editing,
}: {
  children: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Editing | null;
}) => {
  const mobile = useIsMobile();
  const t = useTranslations("@vitnode/forum.topics.templates");
  const title = editing ? t(editing === "new" ? "create" : "edit") : t("title");
  const description = t(editing ? "shared" : "hint");
  const trigger = <Button type="button" variant="outline" />;
  const label = (
    <>
      <NotebookIcon aria-hidden weight="duotone" />
      {t("title")}
    </>
  );
  if (mobile)
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerTrigger render={trigger}>{label}</DrawerTrigger>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger}>{label}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
};

const ReplyTemplates = ({ forumId, userId, append }: ReplyTemplateProps) => {
  const t = useTranslations("@vitnode/forum.topics.templates");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<{
    item: Editing;
    version: number;
  } | null>(null);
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
          body: { expectedVersion: editing?.version ?? data.version, change },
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

  const retry = (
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
  if (query.isLoadingError) {
    return (
      <Empty role="alert">
        <EmptyHeader>
          <NotebookIcon aria-hidden weight="duotone" />
          <EmptyTitle>{t("load_error.title")}</EmptyTitle>
          <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{retry}</EmptyContent>
      </Empty>
    );
  }
  if (!data || (!data.canManage && !data.items.length)) return null;
  const busy = mutation.isPending;
  return (
    <TemplatePicker
      open={open}
      editing={editing?.item ?? null}
      onOpenChange={next => {
        if (busy) return;
        if (next) setEditing(null);
        setOpen(next);
      }}
    >
      {query.isRefetchError && (
        <Alert variant="warning">
          <AlertDescription>
            {t("refresh_error")}
            {retry}
          </AlertDescription>
        </Alert>
      )}
      {editing && data.canManage ? (
        <TemplateEditor editing={editing.item} save={save} />
      ) : (
        <TemplateList
          items={data.items}
          canManage={data.canManage}
          busy={busy}
          save={save}
          edit={item => setEditing({ item, version: data.version })}
          insert={body => {
            if (append(body)) setOpen(false);
            else
              toast.error(t("unavailable"), { description: t("retry_insert") });
          }}
        />
      )}
    </TemplatePicker>
  );
};
export default ReplyTemplates;
