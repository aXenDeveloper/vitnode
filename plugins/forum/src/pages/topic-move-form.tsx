import { ArrowClockwiseIcon, FolderOpenIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  AutoForm,
  AutoFormSubmitButton,
  type ItemAutoFormComponentProps,
} from "@vitnode/core/components/form/auto-form";
import { Button } from "@vitnode/core/components/ui/button";
import { DialogClose, DialogFooter } from "@vitnode/core/components/ui/dialog";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import type { Forum } from "./forum-data";

import {
  forumsQueryOptions,
  invalidateForumTopics,
  moveTopic,
} from "./forum-queries";
import { topicDestinations } from "./topic-destinations";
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

export type MoveTarget =
  | {
      bulk: { count: number; submit: (to: number) => Promise<void> };
      currentForumId?: never;
      topicId?: never;
    }
  | { bulk?: never; currentForumId: number; topicId: number };

const TopicMoveForm = ({
  bulk,
  currentForumId,
  onMoved,
  topicId,
}: {
  onMoved: () => void;
} & MoveTarget) => {
  const t = useTranslations("@vitnode/forum.topics.move");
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
          <ArrowClockwiseIcon aria-hidden="true" />
          {t("retry")}
        </Button>
      </div>
    );
  }

  const targets = topicDestinations(
    forums.data,
    forum => !forum.metadata.redirectUrl,
  );
  const ids = targets.map(forum => String(forum.id));
  const [first, ...rest] = ids;
  if (first === undefined) return null;
  const current = String(currentForumId);

  return (
    <AutoForm
      fields={[
        {
          id: "forum",
          component: props => <MoveForumField {...props} forums={targets} />,
        },
      ]}
      formSchema={z.object({
        forum: bulk
          ? z.enum([first, ...rest])
          : z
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
              <FolderOpenIcon aria-hidden="true" weight="duotone" />
              {bulk ? t("bulk_title", { count: bulk.count }) : t("submit")}
            </AutoFormSubmitButton>
          </DialogFooter>
        </div>
      )}
      onSubmit={async ({ forum }) => {
        if (bulk) {
          await bulk.submit(Number(forum));
          onMoved();
          return;
        }
        const res = await moveTopic(topicId, Number(forum)).catch(() => null);

        if (res?.status !== 200) {
          toast.error(t("failed_title"), {
            description: res?.status === 403 ? t("forbidden") : t("failed"),
          });

          return;
        }

        const { changed } = res;
        if (!changed) {
          toast.info(t("unchanged"), { description: t("unchanged_desc") });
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

export default TopicMoveForm;
