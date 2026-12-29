import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";

import { CheckIcon } from "@phosphor-icons/react/ssr";
import {
  type FormApi,
  type FormAsyncValidateOrFn,
  type FormValidateOrFn,
  type StandardSchemaV1,
  useForm,
  useSelector,
} from "@tanstack/react-form";
import {
  getDefaults,
  getNestedParam,
  getZodInputParams,
  type InputParams,
  isRequiredPath,
} from "@vitnode/api/lib/helpers/auto-form";
import { cn } from "cn";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import z from "zod";

import type { AnyFormFieldApi, FormMode, FormSubmitMeta } from "../ui/form";

import { useCaptcha } from "../../hooks/use-captcha";
import { Button } from "../ui/button";
import { DialogClose, DialogFooter, useDialog } from "../ui/dialog";
import { Field } from "../ui/field";
import {
  areFieldErrorsRevealed,
  Form,
  FormField,
  useFormApi,
} from "../ui/form";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "../ui/tabs";
import { type AutoFormStep, AutoFormStepper } from "./auto-form-stepper";
import { AutoFormStickyFooter } from "./auto-form-sticky-footer";
import { AutoFormStickyHeader } from "./auto-form-sticky-header";
import { AutoFormFieldCollapse } from "./common/field-collapse";
import {
  AUTO_FORM_SPLIT_FIELD_CLASS_NAME,
  type AutoFormFieldLayout,
  AutoFormFieldLayoutProvider,
  useAutoFormFieldLayout,
} from "./common/field-layout";
import { htmlPatternOrUndefined } from "./common/html-pattern";
import { AUTO_FORM_TIP_SLOT } from "./common/tip";

export type { AnyFormFieldApi, FormFieldApi } from "../ui/form";
export { setFormFieldError } from "../ui/form";
export type { AutoFormStep } from "./auto-form-stepper";
export type { AutoFormFieldLayout } from "./common/field-layout";

interface ItemAutoFormSharedProps<T extends z.ZodObject<z.ZodRawShape>> {
  /**
   * Nested fields, rendered and passed to this field's component as
   * `children` - e.g. extra inputs inside a group.
   */
  children?: ItemAutoFormProps<T>[];
  /**
   * Hides the field while it returns `true`; re-evaluated on every change. In
   * the default and tabbed layouts the field slides closed and open (instant
   * under reduced motion) and unmounts once closed; with a custom `layout` it
   * just leaves the `rendered` map.
   */
  hidden?: (values: z.input<T>) => boolean;
  /** The `value` of the {@link AutoFormStep} that owns this field. Defaults to the first step. */
  step?: string;
  /** The `value` of the {@link AutoFormTab} the field shows in. Defaults to the first tab. */
  tab?: string;
}

/**
 * One entry of `AutoForm`'s `fields`. Either a field rendered by `component`,
 * or - without a component - a heading with a `label` and `description`.
 *
 * Either way, `id` must name a key of `formSchema` (a dotted path for a nested
 * object, e.g. `seo.title`); an id the schema does not have renders nothing.
 */
export type ItemAutoFormProps<
  T extends z.ZodObject<z.ZodRawShape> = z.ZodObject<z.ZodRawShape>,
> = ItemAutoFormSharedProps<T> &
  (
    | {
        /**
         * Renders the field, usually one of the `AutoForm*` field components
         * from `@vitnode/core/components/form/fields/*` with the props spread
         * in and a `label` added.
         */
        component: (props: ItemAutoFormComponentProps) => React.ReactNode;
        /** The schema key the field edits. */
        id: string;
      }
    | {
        component?: never;
        description?: React.ReactNode;
        id: string;
        label?: React.ReactNode;
      }
  );

/** One tab of a tabbed `AutoForm`. Fields pick a tab with their `tab`. */
export interface AutoFormTab {
  label: React.ReactNode;
  value: string;
}

/**
 * What `AutoForm` passes to a field's `component`. Spread it into an
 * `AutoForm*` field component, or build a custom field on `field`.
 */
export interface ItemAutoFormComponentProps {
  /** The rendered nested fields declared in the item's `children`. */
  children?: React.ReactNode;
  /**
   * Help text under the field. `AutoForm` fills it from the schema's
   * description (`.describe()`); a component may override it.
   */
  description?: React.ReactNode;
  /** The field's value and change/blur handlers, bound to the form. */
  field: AnyFormFieldApi;
  /** Constraints of an array field's items, read from the schema. */
  itemParams?: InputParams;
  /** Not filled by `AutoForm`; pass it to the field component yourself. */
  label?: React.ReactNode;
  /** Content shown at the right end of the label row. */
  labelRight?: React.ReactNode;
  /**
   * Edit one value per enabled language. Supported by `AutoFormInput`,
   * `AutoFormTextarea` and `AutoFormEditor`; every other field takes it out of
   * the rest props, so it never lands on a DOM element.
   */
  multiLang?: boolean;
  /** Constraints read from the field's Zod schema, plus the field's `aria-invalid` state. */
  otherProps: {
    ["aria-invalid"]?: boolean;
    clearsToEmpty?: boolean;
    enum?: string[];
    isOptional?: boolean;
    maxItems?: number;
    maxLength?: number;
    minItems?: number;
    minLength?: number;
    pattern?: string;
    type?: string;
  };
  /**
   * Extra help opened from a question-mark button beside the label - on
   * hover, click, tap or keyboard. Unlike `description`, it is hidden until
   * asked for. Not filled by `AutoForm`; pass it to the field component
   * yourself, translated. Empty content renders no button.
   */
  tip?: React.ReactNode;
}

type AutoFormValidator<T extends z.ZodObject<z.ZodRawShape>> = StandardSchemaV1<
  z.input<T>,
  z.output<T>
>;

/**
 * The TanStack Form instance behind an `AutoForm`, as its `onSubmit` receives
 * it - for `form.reset()`, or {@link setFormFieldError} after an API error.
 */
export type AutoFormApi<T extends z.ZodObject<z.ZodRawShape>> = FormApi<
  z.input<T>,
  AutoFormValidator<T>,
  AutoFormValidator<T>,
  FormAsyncValidateOrFn<z.input<T>> | undefined,
  FormValidateOrFn<z.input<T>> | undefined,
  FormAsyncValidateOrFn<z.input<T>> | undefined,
  AutoFormValidator<T>,
  FormAsyncValidateOrFn<z.input<T>> | undefined,
  FormValidateOrFn<z.input<T>> | undefined,
  FormAsyncValidateOrFn<z.input<T>> | undefined,
  FormAsyncValidateOrFn<z.input<T>> | undefined,
  FormSubmitMeta
>;

const usesFormValues = <T extends z.ZodObject<z.ZodRawShape>>(
  item: ItemAutoFormProps<T>,
): boolean =>
  typeof item.hidden === "function" ||
  (item.children?.some(child => usesFormValues(child)) ?? false);

// Joined into a string so the form re-renders only when visibility flips,
// not on every keystroke.
const hiddenIdsOf = <T extends z.ZodObject<z.ZodRawShape>>(
  items: ItemAutoFormProps<T>[],
  values: z.input<T>,
): string =>
  items
    .flatMap(item => {
      if (item.hidden?.(values)) return [item.id];
      const nested = item.children ? hiddenIdsOf(item.children, values) : "";

      return nested ? [nested] : [];
    })
    .join("\n");

/** Renders one field's `component` with its props. Used by `AutoForm` and `AutoFormArray`. */
export const AutoFormFieldSlot = ({
  component,
  ...props
}: ItemAutoFormComponentProps & {
  component: (props: ItemAutoFormComponentProps) => React.ReactNode;
}) => <>{component(props)}</>;

const INVALID_FIELD_SELECTOR = "[data-slot=field][data-invalid=true]";
const FOCUSABLE_SELECTOR =
  "input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [contenteditable=true], [tabindex]:not([tabindex='-1'])";

const outermostInvalidFields = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(INVALID_FIELD_SELECTOR)].filter(
    element => !element.parentElement?.closest(INVALID_FIELD_SELECTOR),
  );

// Help buttons sit before the control, so they are never a focus target.
const focusTargetOf = (fieldElement: HTMLElement): HTMLElement | null => {
  const candidates = [
    ...fieldElement.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ].filter(element => element.dataset.slot !== AUTO_FORM_TIP_SLOT);

  return (
    candidates.find(
      element => element.getAttribute("aria-invalid") === "true",
    ) ??
    candidates[0] ??
    null
  );
};

// A damped sine sampled densely and played linearly: three swings that fade
// out on their own, so the shake reads as one fluid motion instead of a
// zigzag. Run through WAAPI so the form does not pull motion's animation
// engine into every bundle that renders it.
const SHAKE_ID = "autoform-shake";
const SHAKE_DURATION_MS = 420;
const SHAKE_AMPLITUDE_PX = 7;
const SHAKE_SWINGS = 3;
const SHAKE_SAMPLES = 36;
const SHAKE_FRAMES: Keyframe[] = Array.from(
  { length: SHAKE_SAMPLES + 1 },
  (_, index) => {
    const progress = index / SHAKE_SAMPLES;
    const x =
      -SHAKE_AMPLITUDE_PX *
      (1 - progress) ** 2 *
      Math.sin(2 * Math.PI * SHAKE_SWINGS * progress);

    return { transform: `translateX(${x.toFixed(2)}px)` };
  },
);

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isShaking = (element: HTMLElement) =>
  element
    .getAnimations()
    .some(
      animation =>
        animation.id === SHAKE_ID && animation.playState === "running",
    );

// A field already mid-shake keeps its motion instead of restarting it, so an
// error that appears on submit shakes once, not twice.
const shakeField = (element: HTMLElement) => {
  if (prefersReducedMotion() || isShaking(element)) return;

  element.animate(SHAKE_FRAMES, {
    duration: SHAKE_DURATION_MS,
    easing: "linear",
    id: SHAKE_ID,
  });
};

/**
 * The field's `Field` wrapper. Shakes every time an error is shown: when one
 * appears and when the message changes to another error. A field inside an
 * invalid parent field stays still; the parent's shake moves both. In the
 * `split` layout it is the settings row's grid.
 */
const AutoFormFieldShell = ({
  className,
  error,
  invalid,
  ...props
}: Omit<React.ComponentProps<typeof Field>, "orientation" | "ref"> & {
  error: string | undefined;
  invalid: boolean;
}) => {
  const fieldLayout = useAutoFormFieldLayout();
  const ref = useRef<HTMLDivElement>(null);
  const shownError = useRef(error);

  useEffect(() => {
    const isNewError = !!error && error !== shownError.current;
    shownError.current = error;

    const element = ref.current;
    // The error changes inside the form store's validation, not in a handler
    // this component owns, so the effect is where the change is observable.
    if (
      !isNewError ||
      !element ||
      element.parentElement?.closest(INVALID_FIELD_SELECTOR)
    ) {
      return;
    }

    shakeField(element);
  }, [error]);

  if (fieldLayout === "split") {
    return (
      <Field
        className={cn(AUTO_FORM_SPLIT_FIELD_CLASS_NAME, className)}
        data-invalid={invalid}
        data-layout="split"
        ref={ref}
        {...props}
      />
    );
  }

  return (
    <Field
      className={className}
      data-invalid={invalid}
      orientation="responsive"
      ref={ref}
      {...props}
    />
  );
};

const belongsToField = (fieldName: string, itemId: string) =>
  fieldName === itemId ||
  fieldName.startsWith(`${itemId}.`) ||
  fieldName.startsWith(`${itemId}[`);

type SubmitButtonProps =
  React.ComponentProps<typeof Button> extends infer Props
    ? Props extends unknown
      ? Omit<Props, "isLoading" | "type">
      : never
    : never;

/**
 * A submit button for an `AutoForm` with a custom `layout`, which renders no
 * button of its own. Shows a spinner while the form submits.
 *
 * Several buttons with different `intent` values can share one form: the
 * clicked button's intent reaches `onSubmit` as `options.intent`.
 */
export const AutoFormSubmitButton = ({
  children,
  className,
  disabled,
  intent,
  variant,
}: {
  children?: React.ReactNode;
  className?: string;
  /** Blocks submitting, e.g. while a required field is still empty. */
  disabled?: boolean;
  intent?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) => {
  const t = useTranslations("core.global");
  const { form } = useFormApi();
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);

  return (
    <Button
      className={className}
      disabled={disabled}
      isLoading={isSubmitting}
      type="submit"
      value={intent}
      variant={variant}
    >
      {children ?? t("submit")}
    </Button>
  );
};

/**
 * `AutoForm`'s submit handler. Runs only with values that passed the schema,
 * already parsed (Zod output, so transforms and defaults are applied).
 *
 * `options.captchaToken` is a fresh token when the form has `captcha`, `""`
 * otherwise; pass it to the fetcher's `captchaToken`. `options.intent` is the
 * `value` of the submit button that was clicked, if any.
 */
export type AutoFormOnSubmit<T extends z.ZodObject<z.ZodRawShape>> = (
  values: z.infer<T>,
  form: AutoFormApi<T>,
  options: {
    captchaToken: string;
    intent?: string;
  },
) => Promise<void> | void;

const revealInvalidFields = (
  root: HTMLElement | null,
  onRevealTab: (tab: string) => void,
) => {
  if (!root) return;

  const invalidFields = outermostInvalidFields(root);
  const [firstInvalidField] = invalidFields;
  if (!firstInvalidField) return;

  const group = firstInvalidField.closest<HTMLElement>(
    "[data-autoform-tab], [data-autoform-step]",
  )?.dataset;
  const tabOfField = group?.autoformTab ?? group?.autoformStep;
  if (tabOfField) onRevealTab(tabOfField);

  // After the tab switch paints, so a field on another tab shakes in view.
  requestAnimationFrame(() => {
    focusTargetOf(firstInvalidField)?.focus();
    for (const field of invalidFields) shakeField(field);
  });
};

const invalidTabsOf = <T extends z.ZodObject<z.ZodRawShape>>({
  fields,
  formMode,
  state,
  tabs,
}: {
  fields: ItemAutoFormProps<T>[];
  formMode: FormMode;
  state: { fieldMeta: object; submissionAttempts: number };
  tabs?: AutoFormTab[];
}) => {
  if (!tabs?.length) return "";

  const invalidNames = (
    Object.entries(state.fieldMeta) as [
      string,
      Parameters<typeof areFieldErrorsRevealed>[1],
    ][]
  )
    .filter(
      ([, meta]) =>
        meta.errors.length > 0 &&
        areFieldErrorsRevealed(formMode, meta, state.submissionAttempts),
    )
    .map(([name]) => name);

  return tabs
    .filter(tab =>
      fields.some(
        item =>
          (item.tab ?? tabs[0].value) === tab.value &&
          invalidNames.some(name => belongsToField(name, item.id)),
      ),
    )
    .map(tab => tab.value)
    .join("\n");
};

const numberOrUndefined = (value: unknown) =>
  typeof value === "number" ? value : undefined;

const stringOrUndefined = (value: unknown) =>
  typeof value === "string" ? value : undefined;

const fieldOtherProps = ({
  invalid,
  isOptional,
  params,
}: {
  invalid: boolean;
  isOptional: boolean;
  params: NonNullable<ReturnType<typeof getNestedParam>>;
}) => ({
  isOptional,
  enum: Array.isArray(params.enum) ? params.enum : undefined,
  maxLength: numberOrUndefined(params.maxLength),
  maxItems: numberOrUndefined(params.maxItems),
  minLength: numberOrUndefined(params.minLength),
  ["aria-invalid"]: invalid,
  minItems: numberOrUndefined(params.minItems),
  pattern: htmlPatternOrUndefined(params.pattern),
  type: stringOrUndefined(params.type),
});

const emptySubmitMeta: FormSubmitMeta = {};

/**
 * A form generated from a Zod object schema: validation, default values,
 * required markers, length limits and error display all come from the schema,
 * and `fields` only says which component renders each key. The form to use for
 * any form in VitNode and its plugins.
 *
 * - Defaults come from the schema's `.default()` values.
 * - The schema validates on mount, on change and on submit; `mode` only decides
 *   when errors become visible. A failed submit reveals every error, switches
 *   to the first tab with one, focuses it and shakes the invalid fields.
 * - Inside a `Dialog` it renders a footer with Cancel and Submit, and the dialog
 *   asks before closing with unsaved changes. Closing or reloading the tab with
 *   unsaved changes asks too (browser `beforeunload`); in-app navigation is not
 *   blocked.
 * - With `steps`, Continue checks the current fields and the last step submits
 *   the whole form. Back and completed steps preserve the values.
 * - With `layout`, no submit button is rendered: add `AutoFormSubmitButton`, or
 *   `AutoFormSheetFooter` in a sheet.
 * - `stickyFooter` swaps the submit button for a save bar that stays at the
 *   bottom of the screen, for long settings pages.
 * - `stickyHeader` adds a save bar that slides in at the top once the form's
 *   start scrolls away, for long editors; with `layout`, place
 *   `AutoFormStickyHeader` yourself to add tabs or actions to it.
 * - `fieldLayout="split"` turns every field into a settings row: label, tip
 *   and description on the left, the control on the right.
 *
 * Browser-only interaction, but safe to render during SSR.
 *
 * @example
 * ```tsx
 * import { AutoForm } from "@vitnode/core/components/form/auto-form";
 * import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
 * import { z } from "zod";
 *
 * const formSchema = z.object({ title: z.string().min(3).max(100) });
 *
 * export const TitleForm = () => (
 *   <AutoForm
 *     fields={[
 *       {
 *         id: "title",
 *         component: props => <AutoFormInput {...props} label="Title" />,
 *       },
 *     ]}
 *     formSchema={formSchema}
 *     onSubmit={async values => {
 *       // values.title is a string of 3-100 characters
 *     }}
 *   />
 * );
 * ```
 */
export function AutoForm<T extends z.ZodObject<z.ZodRawShape>>({
  formSchema,
  mode,
  canSubmitWhenInvalid,
  onSubmit: onSubmitProp,
  captcha,
  fields,
  fieldLayout = "stacked",
  layout,
  steps,
  tabs,
  submitButtonProps,
  stickyFooter,
  stickyHeader,
  children,
  ...props
}: Omit<React.ComponentProps<"form">, "onSubmit"> & {
  /**
   * Passed to TanStack Form. With `true` (the default) every submit re-runs
   * the schema before deciding; with `false` a submit of a form already known
   * to be invalid skips straight to revealing the errors. Invalid fields are
   * revealed and focused either way, and `onSubmit` never runs with invalid
   * values.
   */
  canSubmitWhenInvalid?: boolean;
  /**
   * The app's captcha config, from the middleware API. When set, the built-in
   * submit button stays disabled until the captcha loads and `onSubmit` gets a
   * token.
   */
  captcha?: z.infer<typeof routeMiddlewareSchema>["captcha"];
  /**
   * Leaves without asking about unsaved changes, both the tab and a
   * surrounding `Dialog`. For values nobody would miss, like a one-time code.
   */
  disableBeforeUnload?: boolean;
  /**
   * `split` renders each field as a settings row: label, tip and description
   * on the left, the control on the right, rows divided by a line. It falls
   * back to one column when the form is under 42rem wide. Fields nested under
   * a switch stay stacked inside its row. Defaults to `stacked`.
   */
  fieldLayout?: AutoFormFieldLayout;
  /** Which component renders each schema key, in display order. */
  fields: ItemAutoFormProps<T>[];
  /** Validates the values, and supplies defaults and field constraints. */
  formSchema: T;
  /**
   * Places the rendered fields yourself; receives them keyed by `id`. Replaces
   * the tabs and the built-in submit button.
   */
  layout?: (renderedFields: Record<string, React.ReactNode>) => React.ReactNode;
  /**
   * When a field's errors become visible: after blur (`onTouched`, `onBlur`),
   * after the first change or blur (`onChange`, `all`) or only after a submit
   * (`onSubmit`). Every error shows after a submit. Defaults to `onTouched`.
   */
  mode?: FormMode;
  onSubmit?: AutoFormOnSubmit<T>;
  /**
   * Ordered steps. Assign fields by `step` and optionally render a review on
   * the last step. Replaces tabs and sticky bars. A custom `layout` wins.
   */
  steps?: AutoFormStep<T>[];
  /**
   * Replaces the submit button with a save bar that stays at the bottom of
   * the screen while the form scrolls: an "Unsaved changes" note, Discard and
   * Submit ({@link AutoFormStickyFooter}). Also added after a custom `layout`.
   * Ignored inside a `Dialog`, which has its own footer. `submitButtonProps`
   * `children` and `disabled` still apply.
   */
  stickyFooter?: boolean;
  /**
   * Adds a save bar ({@link AutoFormStickyHeader}) that slides in at the top
   * of the screen once the form's start has scrolled away: an "Unsaved
   * changes" note and Submit. The form keeps its own submit button. For tabs
   * or extra actions in the bar, render `AutoFormStickyHeader` in a custom
   * `layout` instead. Ignored inside a `Dialog`.
   */
  stickyHeader?: boolean;
  /** Props of the built-in submit button; `children` replaces its label. */
  submitButtonProps?: SubmitButtonProps;
  /** Splits the fields into tabs; a tab with an error is marked. */
  tabs?: AutoFormTab[];
}) {
  const {
    isReady,
    getToken: getTokenCaptcha,
    onReset: onResetCaptcha,
  } = useCaptcha(captcha);
  const { setIsDirty } = useDialog();
  const t = useTranslations("core.global");
  const formRef = useRef<HTMLFormElement>(null);
  const stepper = !layout && steps?.length ? steps : undefined;
  const [activeTab, setActiveTab] = useState(
    stepper?.[0].value ?? tabs?.[0]?.value,
  );
  const revealErrors = () => {
    requestAnimationFrame(() => {
      revealInvalidFields(formRef.current, setActiveTab);
    });
  };

  const { defaultValues, inputParams, jsonSchema } = useMemo(() => {
    const schema: z.core.JSONSchema.JSONSchema = z.toJSONSchema(formSchema);

    return {
      defaultValues: getDefaults<T>(schema),
      inputParams: getZodInputParams(schema),
      jsonSchema: schema,
    };
  }, [formSchema]);
  const validator: AutoFormValidator<T> = formSchema;
  const form = useForm({
    canSubmitWhenInvalid: canSubmitWhenInvalid ?? true,
    defaultValues,
    onSubmit: async ({ formApi, meta, value }) => {
      if (stepper && activeTab !== stepper.at(-1)?.value) return;
      const parsedValues = formSchema.safeParse(value);
      if (!parsedValues.success) return;

      await onSubmitProp?.(parsedValues.data, formApi, {
        captchaToken: captcha ? await getTokenCaptcha() : "",
        intent: meta.intent,
      });

      // A server error may belong to a field on an earlier step.
      if (stepper && !formApi.state.isFieldsValid) revealErrors();
      if (captcha) {
        onResetCaptcha();
      }
    },
    onSubmitInvalid: revealErrors,
    onSubmitMeta: emptySubmitMeta,
    validators: {
      onChange: validator,
      onMount: validator,
      onSubmit: validator,
    },
  });

  const hasConditionalFields = fields.some(item => usesFormValues(item));
  const hiddenIds = useSelector(form.store, state =>
    hasConditionalFields ? hiddenIdsOf(fields, state.values) : "",
  );
  const hiddenIdSet = new Set(hiddenIds ? hiddenIds.split("\n") : []);
  const formMode = mode ?? "onTouched";
  const invalidTabs = useSelector(form.store, state =>
    invalidTabsOf({ fields, formMode, state, tabs }),
  );
  const invalidTabValues = new Set(invalidTabs.split("\n"));
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);

  const isFieldVisible = (item: ItemAutoFormProps<T>) =>
    !hiddenIdSet.has(item.id);

  const renderField = (item: ItemAutoFormProps<T>) => {
    const params = getNestedParam(inputParams, item.id);
    if (!params) return null;

    if (!item.component && (item.label || item.description)) {
      return (
        <div key={item.id}>
          {!!item.label && (
            <h3 className="text-xl leading-none font-semibold text-balance">
              {item.label}
            </h3>
          )}
          {!!item.description && (
            <div className="text-muted-foreground text-sm">
              {item.description}
            </div>
          )}
        </div>
      );
    }

    if (!item.component) return null;
    const { component } = item;
    const nestedFields = item.children?.filter(isFieldVisible) ?? [];

    return (
      <FormField
        key={item.id}
        name={item.id}
        render={({ field, fieldState }) => {
          return (
            <AutoFormFieldShell
              error={fieldState.error?.message}
              invalid={fieldState.invalid}
            >
              <AutoFormFieldSlot
                component={component}
                {...(nestedFields.length
                  ? {
                      // Nested fields stack inside their parent's control column.
                      children: (
                        <AutoFormFieldLayoutProvider value="stacked">
                          {nestedFields.map(renderField)}
                        </AutoFormFieldLayoutProvider>
                      ),
                    }
                  : {})}
                description={
                  typeof params.description === "string"
                    ? params.description
                    : ""
                }
                field={field}
                itemParams={
                  "itemParams" in params
                    ? (params.itemParams as InputParams)
                    : undefined
                }
                otherProps={fieldOtherProps({
                  invalid: fieldState.invalid,
                  isOptional: !isRequiredPath(jsonSchema, item.id),
                  params,
                })}
              />
            </AutoFormFieldShell>
          );
        }}
      />
    );
  };

  const renderAnimatedField = (
    item: ItemAutoFormProps<T>,
    spacing: "form" | "tab",
  ) =>
    item.hidden ? (
      <AutoFormFieldCollapse
        key={item.id}
        open={isFieldVisible(item)}
        spacing={spacing}
      >
        {renderField(item)}
      </AutoFormFieldCollapse>
    ) : (
      renderField(item)
    );

  const isSubmitDisabled =
    (!!captcha && !isReady) || !!submitButtonProps?.disabled;
  const stickyFooterBar =
    stickyFooter && !setIsDirty ? (
      <AutoFormStickyFooter disabled={isSubmitDisabled}>
        {submitButtonProps?.children}
      </AutoFormStickyFooter>
    ) : null;

  const stickyHeaderBar =
    stickyHeader && !setIsDirty ? (
      <AutoFormStickyHeader
        // Cancels the form's gap: hidden, the bar takes no space.
        containerClassName="-mb-8"
        disabled={isSubmitDisabled}
        submit={submitButtonProps?.children}
      />
    ) : null;

  const submitButton = (
    <Button
      {...submitButtonProps}
      disabled={isSubmitDisabled}
      isLoading={isSubmitting}
      type="submit"
    >
      {submitButtonProps?.children ??
        (stepper ? (
          <>
            <CheckIcon aria-hidden />
            {t("stepper.finish")}
          </>
        ) : (
          t("submit")
        ))}
    </Button>
  );

  // The first settings row of the form or of a tab needs no line above it.
  const formClassName = cn(
    fieldLayout === "split" &&
      "@container/auto-form [&_[data-autoform-tab]>[data-layout=split]:first-child]:border-t-0 [&_[data-autoform-tab]>[data-layout=split]:first-child]:pt-0 [&>[data-layout=split]:first-child]:border-t-0 [&>[data-layout=split]:first-child]:pt-0",
    props.className,
  );

  if (stepper) {
    return (
      <AutoFormFieldLayoutProvider value={fieldLayout}>
        <AutoFormStepper
          active={activeTab}
          disabled={isSubmitDisabled}
          fields={fields}
          form={form}
          formProps={{ ...props, className: formClassName, ref: formRef }}
          mode={formMode}
          onChange={setActiveTab}
          onInvalid={panel => revealInvalidFields(panel, setActiveTab)}
          renderField={item => renderAnimatedField(item, "tab")}
          steps={stepper}
          submit={submitButton}
        >
          {children}
          {captcha && <div id="vitnode_captcha" />}
        </AutoFormStepper>
      </AutoFormFieldLayoutProvider>
    );
  }

  if (layout) {
    return (
      <AutoFormFieldLayoutProvider value={fieldLayout}>
        <Form
          form={form}
          mode={formMode}
          ref={formRef}
          {...props}
          className={formClassName}
        >
          {stickyHeaderBar}
          {layout(
            Object.fromEntries(
              fields
                .filter(isFieldVisible)
                .map(item => [item.id, renderField(item)]),
            ),
          )}

          {children}

          {captcha && <div id="vitnode_captcha" />}
          {stickyFooterBar}
        </Form>
      </AutoFormFieldLayoutProvider>
    );
  }

  return (
    <AutoFormFieldLayoutProvider value={fieldLayout}>
      <Form
        form={form}
        mode={formMode}
        ref={formRef}
        {...props}
        className={formClassName}
      >
        {stickyHeaderBar}
        {tabs?.length ? (
          <Tabs
            onValueChange={value => {
              setActiveTab(String(value));
            }}
            value={activeTab ?? tabs[0].value}
          >
            <div className="max-w-full overflow-x-auto overscroll-x-contain">
              <TabsList className="min-w-max">
                {tabs.map(tab => (
                  <TabsTrigger key={tab.value} value={tab.value}>
                    {tab.label}
                    {invalidTabValues.has(tab.value) && (
                      <>
                        <span
                          aria-hidden="true"
                          className="bg-destructive size-1.5 shrink-0 rounded-full"
                        />
                        <span className="sr-only">{t("tab_has_errors")}</span>
                      </>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            <TabsPanels>
              {tabs.map(tab => (
                <TabsContent
                  className="flex flex-col gap-6"
                  data-autoform-tab={tab.value}
                  keepMounted
                  key={tab.value}
                  value={tab.value}
                >
                  {fields
                    .filter(item => (item.tab ?? tabs[0].value) === tab.value)
                    .map(item => renderAnimatedField(item, "tab"))}
                </TabsContent>
              ))}
            </TabsPanels>
          </Tabs>
        ) : (
          fields.map(item => renderAnimatedField(item, "form"))
        )}

        {children}

        {captcha && <div id="vitnode_captcha" />}
        {setIsDirty ? (
          <DialogFooter>
            <DialogClose
              render={<Button variant="ghost">{t("cancel")}</Button>}
            />
            {submitButton}
          </DialogFooter>
        ) : (
          (stickyFooterBar ?? submitButton)
        )}
      </Form>
    </AutoFormFieldLayoutProvider>
  );
}
