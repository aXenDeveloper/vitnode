import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "../ui/button";
import { useFormApi } from "../ui/form";

/** Where the bar sticks, in px from the top (`top-3`). */
const STUCK_AT = 12;

/**
 * True while the sticky element `ref` is stuck at the top: its natural
 * place has scrolled past. One element, so it adds no extra gap to a
 * flex parent.
 */
const useIsStuck = (ref: React.RefObject<HTMLElement | null>) => {
  const [stuck, setStuck] = React.useState(false);
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        setStuck(
          !entry.isIntersecting && entry.boundingClientRect.top <= STUCK_AT + 1,
        );
      },
      { rootMargin: `-${String(STUCK_AT + 1)}px 0px 0px 0px`, threshold: 0 },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [ref]);

  return stuck;
};

/**
 * A save bar that slides in at the top of the screen once the place it is
 * rendered at has scrolled away, like the blog article editor's: optional
 * leading content (e.g. language tabs), an "Unsaved changes" note, `actions`
 * and Submit. Render it right after the page heading, inside an `AutoForm`
 * (a custom `layout`, or `stickyHeader` for the bare bar). It keeps the form's
 * actions in reach on long editors, where a bottom bar would cover content.
 *
 * @example
 * ```tsx
 * <AutoForm
 *   formSchema={schema}
 *   layout={fields => (
 *     <>
 *       <PageTitle h1="Edit article">
 *         <AutoFormSubmitButton>Save</AutoFormSubmitButton>
 *       </PageTitle>
 *       <AutoFormStickyHeader actions={<PreviewButton />}>
 *         <LanguageTabs />
 *       </AutoFormStickyHeader>
 *       {fields.title}
 *       {fields.body}
 *     </>
 *   )}
 *   onSubmit={save}
 * />
 * ```
 */
export const AutoFormStickyHeader = ({
  actions,
  children,
  className,
  containerClassName,
  disabled = false,
  submit,
  submitVariant = "outline",
  trailing,
}: {
  /** Buttons before Submit, e.g. a preview. */
  actions?: React.ReactNode;
  /** Leading content at the bar's start, e.g. language tabs or a title. */
  children?: React.ReactNode;
  className?: string;
  /**
   * Classes of the zero-height sticky element, e.g. a negative margin that
   * cancels its parent's `gap` so the bar adds no space while hidden.
   */
  containerClassName?: string;
  /** Disables Submit. Defaults to `false`. */
  disabled?: boolean;
  /** The submit button's content. Defaults to a save icon and "Save". */
  submit?: React.ReactNode;
  /** Defaults to `outline`, so a `trailing` primary action can stand out. */
  submitVariant?: React.ComponentProps<typeof Button>["variant"];
  /** After Submit, e.g. a primary "Publish". */
  trailing?: React.ReactNode;
}) => {
  const t = useTranslations("core.global");
  const { form } = useFormApi();
  const isDirty = useSelector(form.store, state => !state.isDefaultValue);
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);
  const sticky = React.useRef<HTMLDivElement>(null);
  const past = useIsStuck(sticky);

  return (
    <div
      className={cn("sticky top-3 z-30 h-0", containerClassName)}
      data-slot="auto-form-sticky-header"
      ref={sticky}
    >
      <div
        className={cn(
          "bg-background/90 supports-backdrop-filter:bg-background/75 ring-foreground/10 absolute inset-x-0 top-[env(safe-area-inset-top)] flex flex-wrap items-center gap-2 rounded-xl px-2 py-2 shadow-lg ring-1 backdrop-blur transition-[opacity,translate] ease-out motion-reduce:transition-opacity sm:px-3",
          past
            ? "translate-y-0 opacity-100 duration-200"
            : "pointer-events-none -translate-y-2 opacity-0 duration-150",
          className,
        )}
        inert={!past}
      >
        {children ? <div className="max-w-full min-w-0">{children}</div> : null}
        <div className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2">
          <p
            aria-live="polite"
            className="text-muted-foreground min-w-0 text-sm wrap-anywhere max-sm:sr-only"
          >
            {isDirty ? t("unsaved_changes") : null}
          </p>
          {actions}
          <Button
            className="h-auto min-h-10 max-w-full py-2 text-center wrap-anywhere whitespace-normal"
            disabled={disabled}
            isLoading={isSubmitting}
            type="submit"
            variant={submitVariant}
          >
            {submit ?? (
              <>
                <FloppyDiskIcon aria-hidden="true" weight="duotone" />
                {t("save")}
              </>
            )}
          </Button>
          {trailing}
        </div>
      </div>
    </div>
  );
};
