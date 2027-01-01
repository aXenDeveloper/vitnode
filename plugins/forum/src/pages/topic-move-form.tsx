import { ArrowClockwiseIcon, FolderOpenIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  AutoForm,
  AutoFormSubmitButton,
  setFormFieldError,
  type ItemAutoFormComponentProps,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormLabel } from "@vitnode/core/components/form/common/label";
import { Button } from "@vitnode/core/components/ui/button";
import { DialogClose, DialogFooter } from "@vitnode/core/components/ui/dialog";
import {
  FormMessage,
  useFormApi,
  useFormField,
} from "@vitnode/core/components/ui/form";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import type { PrefixOptions } from "@/content/prefix";

import type { Forum } from "./forum-data";
import type { PrefixChoices } from "./prefix-queries";

import {
  forumsQueryOptions,
  invalidateForumTopics,
  moveTopic,
} from "./forum-queries";
import {
  needsNewPrefix,
  prefixChoicesOf,
  usePrefixOptions,
} from "./prefix-queries";
import { topicDestinations } from "./topic-destinations";
import { ForumCascader, ForumDescription } from "./topic-forum-picker";
import { PrefixSelect } from "./topic-prefix";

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

export type MoveTarget = {
  /** The prefixes of the topics being moved; `null` for none. */
  prefixes: readonly (null | number)[];
} & (
  | {
      bulk: {
        count: number;
        /** `prefix` is for the topics whose own one cannot come along. */
        submit: (to: number, prefix?: number) => Promise<void>;
      };
      currentForumId?: never;
      topicId?: never;
    }
  | { bulk?: never; currentForumId: number; topicId: number }
);

/** Asks for a prefix only when a topic would arrive without the one it had. */
const MovePrefixField = ({
  choices,
  field,
}: ItemAutoFormComponentProps & { choices: PrefixChoices }) => {
  const t = useTranslations("@vitnode/forum.topics.move.prefix");
  const { error, formDescriptionId, formItemId, formMessageId } =
    useFormField();
  const value =
    choices.usable.find(prefix => prefix.id === field.value) ?? null;

  return (
    <div className="flex flex-col gap-2">
      <AutoFormLabel isOptional={!choices.required}>{t("label")}</AutoFormLabel>
      <PrefixSelect
        descriptionId={formDescriptionId}
        errorId={error ? formMessageId : undefined}
        id={formItemId}
        label={t("label")}
        none={t("none")}
        onBlur={field.onBlur}
        onChange={prefix => field.onChange(prefix?.id ?? null)}
        options={choices.usable}
        value={value}
      />
      <p
        className="text-muted-foreground text-sm leading-relaxed text-pretty"
        id={formDescriptionId}
      >
        {t(choices.required ? "required_desc" : "desc")}
      </p>
      <FormMessage />
    </div>
  );
};

/** {@link MovePrefixField} for the forum chosen in the form right now. */
const MovePrefixFieldFor = ({
  options,
  ...props
}: ItemAutoFormComponentProps & { options: PrefixOptions | undefined }) => {
  const { form } = useFormApi();
  const forum = useSelector(
    form.store,
    state => (state.values as { forum?: string }).forum,
  );

  return (
    <MovePrefixField
      {...props}
      choices={prefixChoicesOf(options, Number(forum))}
    />
  );
};

const TopicMoveForm = ({
  bulk,
  currentForumId,
  onMoved,
  prefixes,
  topicId,
}: {
  onMoved: () => void;
} & MoveTarget) => {
  const t = useTranslations("@vitnode/forum.topics.move");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const router = useRouter();
  const forums = useQuery(forumsQueryOptions(locale));
  const options = usePrefixOptions();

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
  const asksForPrefix = (forumId: number) => {
    const choices = prefixChoicesOf(options, forumId);

    return (
      forumId !== currentForumId &&
      choices.usable.length > 0 &&
      prefixes.some(prefix => needsNewPrefix(choices, prefix))
    );
  };

  return (
    <AutoForm
      fields={[
        {
          id: "forum",
          component: props => <MoveForumField {...props} forums={targets} />,
        },
        {
          id: "prefix",
          component: ({ field, ...props }) => (
            <MovePrefixFieldFor {...props} field={field} options={options} />
          ),
          hidden: ({ forum }) => !asksForPrefix(Number(forum)),
        },
      ]}
      formSchema={z.object({
        forum: bulk
          ? z.enum([first, ...rest])
          : z
              .enum([first, ...rest])
              .default(ids.includes(current) ? current : first),
        prefix: z.number().nullable().default(null),
      })}
      layout={rendered => (
        <div className="flex flex-col gap-6">
          {rendered.forum}
          {rendered.prefix}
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
      onSubmit={async ({ forum, prefix }, form) => {
        const choices = prefixChoicesOf(options, Number(forum));
        // One picked for another forum may still be in the form.
        const chosen = asksForPrefix(Number(forum))
          ? choices.usable.find(item => item.id === prefix)?.id
          : undefined;
        if (asksForPrefix(Number(forum)) && choices.required && !chosen) {
          setFormFieldError(form, "prefix", t("prefix.missing"));

          return;
        }
        if (bulk) {
          await bulk.submit(Number(forum), chosen);
          onMoved();
          return;
        }
        const res = await moveTopic(topicId, Number(forum), chosen).catch(
          () => null,
        );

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
