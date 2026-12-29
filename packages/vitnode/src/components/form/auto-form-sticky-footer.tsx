import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "../motion-features";
import { Button } from "../ui/button";
import { useFormApi } from "../ui/form";
import { ValueSwap } from "../ui/value-swap";

const EASE_OUT = [0.32, 0.72, 0, 1] as const;

/**
 * A save bar that stays at the bottom of the screen while a long `AutoForm`
 * scrolls: an "Unsaved changes" note, Discard and Submit. `AutoForm` renders
 * it for you with `stickyFooter`; render it yourself at the end of a custom
 * `layout`.
 *
 * Submit stays disabled until a value differs from its default and shows a
 * spinner while submitting. Discard appears only with unsaved changes and
 * resets the form to its defaults, so call `form.reset(values)` in `onSubmit`
 * after a save to make the saved values the new defaults.
 *
 * The note cross-fades as it changes and Discard fades in and out, without
 * movement for users who prefer reduced motion.
 *
 * The bar spans its parent's width. Inside a padded page, cancel the padding
 * with `className` (e.g. `-mx-4 px-4`) to run it edge to edge.
 *
 * @example
 * ```tsx
 * <AutoForm
 *   fields={fields}
 *   formSchema={formSchema}
 *   layout={rendered => (
 *     <>
 *       <section className="flex flex-col gap-6">
 *         {rendered.name}
 *         {rendered.description}
 *       </section>
 *       <AutoFormStickyFooter status={saved ? "All changes saved." : null} />
 *     </>
 *   )}
 *   onSubmit={async (values, form) => {
 *     await save(values);
 *     form.reset(values);
 *   }}
 * />
 * ```
 */
export const AutoFormStickyFooter = ({
  canSubmitUnchanged = false,
  children,
  className,
  disabled = false,
  status,
  trailing,
}: {
  /**
   * Keeps Submit enabled with nothing edited, for a form whose starting values
   * are worth saving as they are. Defaults to `false`.
   */
  canSubmitUnchanged?: boolean;
  /** The submit button's content. Defaults to a save icon and "Save". */
  children?: React.ReactNode;
  className?: string;
  /** Disables Submit even with unsaved changes. Defaults to `false`. */
  disabled?: boolean;
  /**
   * Shown in place of the "Unsaved changes" note while nothing is unsaved,
   * e.g. "All changes saved." after a save.
   */
  status?: React.ReactNode;
  /**
   * Shown right after the note, saved or not, e.g. an action that resets the
   * values. After it, so appearing or leaving never moves the note.
   */
  trailing?: React.ReactNode;
}) => {
  const t = useTranslations("core.global");
  const { form } = useFormApi();
  const isDirty = useSelector(form.store, state => !state.isDefaultValue);
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);
  const reduceMotion = useReducedMotion();
  let note: "dirty" | "idle" | "status" = "idle";
  if (isDirty) note = "dirty";
  else if (status) note = "status";

  return (
    <div
      className={cn(
        "bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky bottom-(--mobile-nav-offset,0px) z-10 flex flex-wrap items-center justify-between gap-3 border-t pt-3 pb-[max(--spacing(3),env(safe-area-inset-bottom))] backdrop-blur in-[[role=dialog]]:bottom-0",
        className,
      )}
      data-slot="auto-form-sticky-footer"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <p
          aria-live="polite"
          className={cn(
            "min-w-0 text-sm leading-relaxed transition-colors duration-200 ease-out",
            isDirty ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <ValueSwap swapKey={note}>
            {/* One line: while the width eases to the new note, a longer
                note is clipped instead of wrapping and growing the bar. */}
            <span className="truncate whitespace-nowrap">
              {isDirty ? t("unsaved_changes") : status}
            </span>
          </ValueSwap>
        </p>
        {trailing}
      </div>
      <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
        <MotionFeatures>
          <AnimatePresence initial={false} mode="popLayout">
            {isDirty ? (
              <m.div
                animate={{ opacity: 1, scale: 1 }}
                className="max-w-full"
                exit={{
                  opacity: 0,
                  scale: reduceMotion ? 1 : 0.97,
                  transition: { duration: 0.15, ease: EASE_OUT },
                }}
                initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.97 }}
                key="discard"
                transition={{ duration: 0.2, ease: EASE_OUT }}
              >
                <Button
                  className="h-auto min-h-10 max-w-full py-2 text-center wrap-anywhere whitespace-normal"
                  disabled={isSubmitting}
                  onClick={() => {
                    form.reset();
                  }}
                  type="button"
                  variant="ghost"
                >
                  {t("discard")}
                </Button>
              </m.div>
            ) : null}
          </AnimatePresence>
        </MotionFeatures>
        <Button
          className="h-auto min-h-10 max-w-full py-2 text-center wrap-anywhere whitespace-normal"
          disabled={disabled || !(isDirty || canSubmitUnchanged)}
          isLoading={isSubmitting}
          type="submit"
        >
          {children ?? (
            <>
              <FloppyDiskIcon aria-hidden="true" weight="duotone" />
              {t("save")}
            </>
          )}
        </Button>
      </div>
    </div>
  );
};
