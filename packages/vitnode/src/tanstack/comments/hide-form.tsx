import { EyeSlashIcon, ShieldIcon } from "@phosphor-icons/react/ssr";
import { CONTENT_HIDDEN_REASON_MAX_LENGTH } from "@vitnode/api/content/const";
import { cn } from "cn";
import { useTranslations } from "use-intl";
import { z } from "zod";

import {
  AutoForm,
  type AutoFormOnSubmit,
  AutoFormSubmitButton,
} from "@/components/form/auto-form";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { Button } from "@/components/ui/button";
import { PopoverDescription } from "@/components/ui/popover";

export interface ContentCommentHideFormProps {
  /** Who still sees the comment once hidden, shown under the reason. */
  description: string;
  onCancel: () => void;
  /** Hides the comment; `reason` is `null` when left empty. */
  onHide: (reason: null | string) => Promise<void>;
}

/** The character counter shows once fewer than this many are left. */
const COUNTER_FROM = 100;

const formSchema = z.object({
  hideReason: z
    .string()
    .trim()
    .max(CONTENT_HIDDEN_REASON_MAX_LENGTH)
    .default(""),
});

/**
 * The optional reason asked before hiding a comment, inside a hide popover.
 * A one-line field that grows; Enter hides, Shift+Enter adds a line.
 * Lazy-loaded.
 */
const ContentCommentHideForm = ({
  description,
  onCancel,
  onHide,
}: ContentCommentHideFormProps) => {
  const t = useTranslations("core.comments");

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async ({
    hideReason,
  }) => {
    await onHide(hideReason === "" ? null : hideReason);
  };

  return (
    <AutoForm
      className="flex flex-col gap-3"
      fields={[
        {
          id: "hideReason",
          component: props => {
            const left =
              CONTENT_HIDDEN_REASON_MAX_LENGTH -
              String(props.field.value ?? "").length;

            return (
              <>
                <AutoFormTextarea
                  {...props}
                  aria-label={t("visibility.hide.reason")}
                  autoFocus
                  className="max-h-40 min-h-9 resize-none py-1.5 leading-relaxed"
                  onKeyDown={e => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder={t("visibility.hide.reason_placeholder")}
                  rows={1}
                />
                <p className="text-muted-foreground flex items-start gap-1.5 px-1 text-sm leading-relaxed">
                  <ShieldIcon
                    aria-hidden="true"
                    className="mt-1 size-3.5 shrink-0"
                    weight="duotone"
                  />
                  <PopoverDescription
                    className="flex-1 text-pretty"
                    render={<span />}
                  >
                    {description}
                  </PopoverDescription>
                  {left < COUNTER_FROM ? (
                    <span
                      aria-live="polite"
                      className={cn("tabular-nums", left < 20 && "text-warn")}
                    >
                      {left}
                    </span>
                  ) : null}
                </p>
              </>
            );
          },
        },
      ]}
      formSchema={formSchema}
      layout={fields => <>{fields.hideReason}</>}
      mode="onSubmit"
      onSubmit={onSubmit}
    >
      <div className="flex flex-wrap items-center justify-end gap-1">
        <Button onClick={onCancel} type="button" variant="ghost">
          {t("form.cancel")}
        </Button>
        <AutoFormSubmitButton>
          <EyeSlashIcon aria-hidden="true" weight="duotone" />
          {t("visibility.hide.action")}
        </AutoFormSubmitButton>
      </div>
    </AutoForm>
  );
};

export default ContentCommentHideForm;
