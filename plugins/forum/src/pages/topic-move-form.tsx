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
import { MoveToFolder } from "@vitnode/core/components/ui/move-to-folder";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import type { TopicDestination } from "./topic-destinations";

import {
  forumsQueryOptions,
  invalidateForumTopics,
  moveTopic,
} from "./forum-queries";
import { topicDestinations } from "./topic-destinations";
import { ForumDescription } from "./topic-forum-picker";

const MoveForumField = ({
  currentId,
  field,
  forums,
  submit,
}: ItemAutoFormComponentProps & {
  currentId?: number;
  forums: TopicDestination[];
  submit: string;
}) => {
  const t = useTranslations("@vitnode/forum.topics.move");
  const selected = forums.find(
    forum => forum.id !== currentId && String(forum.id) === field.value,
  );
  // topicDestinations returns parents before children, including skipped names.
  const paths = new Map<number, string[]>();
  const folders = forums.map(forum => {
    const name = forum.label ?? forum.name;
    const { parentId } = forum;
    const path = parentId === null ? [] : (paths.get(parentId) ?? []);
    paths.set(forum.id, [...path, name]);

    return {
      id: String(forum.id),
      name,
      parentId: parentId === null ? null : String(parentId),
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <MoveToFolder
        currentId={currentId?.toString()}
        folders={folders}
        labels={{
          current: t("current"),
          empty: t("empty"),
          legend: t("destination"),
          search: t("search"),
        }}
        onValueChange={id => {
          field.onChange(id);
          field.onBlur();
        }}
        value={selected?.id.toString()}
      />
      {selected && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium wrap-anywhere" role="status">
            {t("move_to", {
              forum: paths.get(selected.id)?.join(" / ") ?? selected.name,
            })}
          </p>
          <ForumDescription forum={selected} />
        </div>
      )}
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="ghost">
              {t("cancel")}
            </Button>
          }
        />
        <AutoFormSubmitButton disabled={!selected}>
          <FolderOpenIcon aria-hidden="true" weight="duotone" />
          {submit}
        </AutoFormSubmitButton>
      </DialogFooter>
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
  const ids = targets
    .filter(forum => forum.id !== currentForumId)
    .map(forum => String(forum.id));
  const [first, ...rest] = ids;
  if (first === undefined) {
    return (
      <p className="text-muted-foreground text-sm" role="status">
        {t("unavailable")}
      </p>
    );
  }

  return (
    <AutoForm
      fields={[
        {
          id: "forum",
          component: props => (
            <MoveForumField
              {...props}
              currentId={currentForumId}
              forums={targets}
              submit={
                bulk ? t("bulk_title", { count: bulk.count }) : t("submit")
              }
            />
          ),
        },
      ]}
      formSchema={z.object({ forum: z.enum([first, ...rest]) })}
      layout={rendered => <>{rendered.forum}</>}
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
