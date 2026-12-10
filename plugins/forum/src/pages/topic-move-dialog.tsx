import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  AutoForm,
  AutoFormSubmitButton,
  type ItemAutoFormComponentProps,
} from "@vitnode/core/components/form/auto-form";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { FolderInputIcon, RotateCwIcon } from "lucide-react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import { manifest } from "@/manifest.gen";

import type { Forum } from "./forum-data";

import { forumsQueryOptions, invalidateForumTopics } from "./forum-queries";
import { ForumCascader, ForumDescription } from "./topic-forum-picker";

/** The picker with the chosen forum's description under it, as it changes. */
const MoveForumField = ({
  forums,
  ...props
}: ItemAutoFormComponentProps & { forums: Forum[] }) => {
  const t = useTranslations("@vitnode/forum.topics.move");
  const value =
    typeof props.field.value === "string" ? props.field.value : undefined;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <ForumCascader
          {...props}
          branchLabel={forum => t("move_to", { forum })}
          forums={forums}
        />
      </div>
      <ForumDescription
        forum={forums.find(forum => String(forum.id) === value)}
      />
    </div>
  );
};

const TopicMoveForm = ({
  currentForumId,
  onMoved,
  topicId,
}: {
  currentForumId: number;
  onMoved: () => void;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.move");
  const tErrors = useTranslations("core.global.errors");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const router = useRouter();
  const forums = useQuery(forumsQueryOptions(locale));

  if (forums.isPending) return <FormFieldsPendingSkeleton rows={1} />;

  if (forums.isError) {
    return (
      <div
        className="bg-destructive/10 text-destructive flex flex-col items-start gap-3 rounded-md p-3 text-sm leading-relaxed"
        role="alert"
      >
        <p className="text-pretty">{t("load_error")}</p>
        <Button
          isLoading={forums.isFetching}
          onClick={() => {
            void forums.refetch();
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <RotateCwIcon aria-hidden="true" />
          {t("retry")}
        </Button>
      </div>
    );
  }

  const ids = forums.data.map(forum => String(forum.id));
  const [first, ...rest] = ids;
  if (first === undefined) return null;
  const current = String(currentForumId);

  return (
    <AutoForm
      fields={[
        {
          id: "forum",
          component: props => (
            <MoveForumField {...props} forums={forums.data} />
          ),
        },
      ]}
      formSchema={z.object({
        forum: z
          .enum([first, ...rest])
          .default(ids.includes(current) ? current : first),
      })}
      layout={rendered => (
        <div className="flex flex-col gap-6">
          {rendered.forum}
          <DialogFooter>
            <DialogClose
              render={
                <Button type="button" variant="ghost">
                  {t("cancel")}
                </Button>
              }
            />
            <AutoFormSubmitButton>
              <FolderInputIcon aria-hidden="true" />
              {t("submit")}
            </AutoFormSubmitButton>
          </DialogFooter>
        </div>
      )}
      onSubmit={async ({ forum }) => {
        const res = await fetcher({
          plugin: manifest.id,
          method: "post",
          module: "content/topics",
          path: "/{id}/move",
          args: { params: { id: topicId }, body: { to: Number(forum) } },
        });

        if (res.status !== 200) {
          toast.error(tErrors("title"), {
            description: res.status === 403 ? t("forbidden") : t("failed"),
          });

          return;
        }

        const { changed } = await res.json();
        if (!changed) {
          toast.info(t("unchanged"));
          onMoved();

          return;
        }

        await invalidateForumTopics(queryClient);
        await router.invalidate();
        toast.success(t("success"), {
          description: forums.data.find(item => String(item.id) === forum)
            ?.name,
        });
        onMoved();
      }}
    />
  );
};

/**
 * Moves a topic into another forum, opened from the topic's **More actions**
 * menu. Shown to moderators with `can_move` in the topic's forum; the API
 * checks the destination too.
 */
export const TopicMoveDialog = ({
  currentForumId,
  onOpenChange,
  open,
  title,
  topicId,
}: {
  currentForumId: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.move");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-balance">{t("title")}</DialogTitle>
          <DialogDescription className="text-pretty">
            {t.rich("desc", {
              title: () => (
                <span className="text-foreground font-semibold">{title}</span>
              ),
            })}
          </DialogDescription>
        </DialogHeader>
        <TopicMoveForm
          currentForumId={currentForumId}
          onMoved={() => {
            onOpenChange(false);
          }}
          topicId={topicId}
        />
      </DialogContent>
    </Dialog>
  );
};
