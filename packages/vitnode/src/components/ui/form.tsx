import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import {
  type AnyFieldApi,
  type AnyFormApi,
  Field as FormFieldPrimitive,
  useSelector,
} from "@tanstack/react-form";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { useBeforeUnload } from "../../hooks/use-before-unload";
import { useDialog } from "./dialog";
import { FieldError } from "./field";

/**
 * When a field's validation errors become visible: after blur (`onTouched`,
 * `onBlur`), after the first change or blur (`onChange`, `all`) or only after a submit
 * (`onSubmit`). After any submit attempt every error is shown.
 */
export type FormMode = "all" | "onBlur" | "onChange" | "onSubmit" | "onTouched";

export interface FormSubmitMeta {
  /** The `value` of the submit button that was clicked, if it has one. */
  intent?: string;
}

export interface FormFieldChangeEvent {
  target: { checked?: boolean; type?: string; value?: unknown };
}

/** One field's value and handlers, as a field component receives them. */
export interface FormFieldApi<TValue = unknown> {
  disabled?: boolean;
  /** The field's key in the form values; also the base of its element ids. */
  name: string;
  /** Marks the field blurred, which reveals its errors in the `onBlur` and `onTouched` modes. */
  onBlur: () => void;
  /** Takes the new value, or an input's change event (a checkbox's `checked` is read). */
  onChange: (change: FormFieldChangeEvent | TValue) => void;
  value: TValue;
}

// oxlint-disable-next-line typescript/no-explicit-any
export type AnyFormFieldApi = FormFieldApi<any>;

export interface FormFieldError {
  message: string;
}

export interface FormFieldState {
  error?: FormFieldError;
  errors: FormFieldError[];
  invalid: boolean;
  isDirty: boolean;
  isTouched: boolean;
}

interface FormContextValue {
  /**
   * Whether the form may submit now: `false`, with a toast saying why, while a
   * file is still uploading. Check it before calling `form.handleSubmit`
   * yourself; the form's own submit already does.
   */
  canSubmit: () => boolean;
  form: AnyFormApi;
  formId: string;
  mode: FormMode;
  trackUpload: () => () => void;
}

// The page and a dialog can both have a "title" field. Server errors arrive
// outside React, so look up the mounted form by its stable TanStack store.
const formIds = new WeakMap<AnyFormApi["store"], string>();

const FormContext = React.createContext<FormContextValue | null>(null);

const useFormApi = () => {
  const context = React.use(FormContext);

  if (!context) {
    throw new Error("useFormApi should be used within <Form>");
  }

  return context;
};

/**
 * Holds back the surrounding form's submit while `isPending`: a file still
 * uploading has no id to save yet. Does nothing outside a form.
 */
const useFormPendingUpload = (isPending: boolean) => {
  const trackUpload = React.use(FormContext)?.trackUpload;

  React.useEffect(() => {
    if (!isPending) return;

    return trackUpload?.();
  }, [isPending, trackUpload]);
};

const valueOfChange = (change: unknown): unknown => {
  if (change === null || typeof change !== "object" || !("target" in change)) {
    return change;
  }

  const { target } = change as { target: HTMLInputElement };

  return target.type === "checkbox" ? target.checked : target.value;
};

const toFormFieldApi = (field: AnyFieldApi): AnyFormFieldApi => ({
  name: field.name,
  onBlur: () => {
    field.handleBlur();
  },
  onChange: change => {
    if (field.state.meta.errorMap.onServer !== undefined) {
      field.setErrorMap({ onServer: undefined });
    }

    field.handleChange(valueOfChange(change));
  },
  value: field.state.value,
});

const toFormFieldError = (error: unknown): FormFieldError | undefined => {
  if (typeof error === "string") {
    return { message: error };
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return { message: error.message };
  }

  return undefined;
};

const areFieldErrorsRevealed = (
  mode: FormMode,
  meta: AnyFieldApi["state"]["meta"],
  submissionAttempts: number,
): boolean => {
  if (submissionAttempts > 0) {
    return true;
  }

  if (mode === "all" || mode === "onChange") {
    return meta.isTouched;
  }

  if (mode === "onBlur" || mode === "onTouched") {
    return meta.isBlurred;
  }

  return false;
};

const toFormFieldState = (
  field: AnyFieldApi,
  mode: FormMode,
  submissionAttempts: number,
): FormFieldState => {
  const { meta } = field.state;
  const errors = areFieldErrorsRevealed(mode, meta, submissionAttempts)
    ? meta.errors
        .map(toFormFieldError)
        .filter(error => error !== undefined)
        .filter(
          (error, at, all) =>
            all.findIndex(other => other.message === error.message) === at,
        )
    : [];

  return {
    error: errors[0],
    errors,
    invalid: errors.length > 0,
    isDirty: meta.isDirty,
    isTouched: meta.isTouched,
  };
};

const submitIntentOf = (
  event: React.SyntheticEvent<HTMLFormElement>,
): string | undefined => {
  const native = event.nativeEvent;
  if (!("submitter" in native)) return undefined;

  const { submitter } = native as SubmitEvent;

  return submitter instanceof HTMLButtonElement && submitter.value !== ""
    ? submitter.value
    : undefined;
};

/**
 * Shows an error on one field after a submit - typically a server answer such
 * as "this title is taken". It stays until the field's value changes, and the
 * field is focused unless `shouldFocus` is `false`.
 *
 * @example
 * ```ts
 * if (res.status === 409) setFormFieldError(form, "title", t("errors.unique"));
 * ```
 */
const setFormFieldError = (
  form: AnyFormApi,
  name: string,
  message: string,
  options?: { shouldFocus?: boolean },
) => {
  form.setFieldMeta(name, previous => ({
    ...previous,
    errorMap: { ...previous.errorMap, onServer: [{ message }] },
    errorSourceMap: { ...previous.errorSourceMap, onServer: "field" },
  }));

  if (options?.shouldFocus !== false) {
    const formId = formIds.get(form.store);
    if (!formId) return;

    const control = document.getElementById(`${formId}-${name}-form-item`);
    const editor = control?.querySelector<HTMLElement>(
      "[contenteditable=true]",
    );
    (editor ?? control)?.focus();
  }
};

const pushFormFieldValue = (form: AnyFormApi, name: string, value: unknown) => {
  form.pushFieldValue(name as never, value);
};

const removeFormFieldValue = (
  form: AnyFormApi,
  name: string,
  index: number,
) => {
  void form.removeFieldValue(name as never, index);
};

/**
 * The `<form>` behind `AutoForm`, for a form built on a TanStack Form instance
 * directly. Prefer `AutoForm`.
 *
 * Unless `disableBeforeUnload` is set, closing or reloading the tab with
 * unsaved changes asks for confirmation (browser `beforeunload`; in-app
 * navigation is not blocked), and an enclosing `Dialog` asks before closing.
 */
function Form({
  children,
  className,
  disableBeforeUnload,
  form,
  mode = "onTouched",
  ...props
}: Omit<React.ComponentProps<"form">, "onSubmit"> & {
  disableBeforeUnload?: boolean;
  form: AnyFormApi;
  mode?: FormMode;
}) {
  const t = useTranslations("core.global");
  const formIsDirty = useSelector(form.store, state => !state.isDefaultValue);
  useBeforeUnload(
    formIsDirty && !disableBeforeUnload,
    `${t("are_you_sure_want_to_leave_form.title")} ${t("are_you_sure_want_to_leave_form.desc")}`,
  );
  const { setIsDirty } = useDialog();
  const pendingUploads = React.useRef(0);
  const trackUpload = React.useCallback(() => {
    pendingUploads.current += 1;

    return () => {
      pendingUploads.current -= 1;
    };
  }, []);
  const canSubmit = React.useCallback(() => {
    if (pendingUploads.current === 0) return true;
    toast.warning(t("file.pending_submit"), {
      description: t("file.pending_submit_desc"),
      id: "form-pending-upload",
    });

    return false;
  }, [t]);
  const formId = React.useId();
  React.useLayoutEffect(() => {
    formIds.set(form.store, formId);

    return () => {
      if (formIds.get(form.store) === formId) formIds.delete(form.store);
    };
  }, [form.store, formId]);

  const context = React.useMemo(
    () => ({ canSubmit, form, formId, mode, trackUpload }),
    [canSubmit, form, formId, mode, trackUpload],
  );

  React.useEffect(() => {
    if (disableBeforeUnload) return;

    setIsDirty?.(formIsDirty);
  }, [formIsDirty, disableBeforeUnload, setIsDirty]);

  return (
    <FormContext value={context}>
      <form
        // Before hydration, native submission must keep credentials out of the URL.
        method="post"
        className={cn("flex flex-col gap-8", className)}
        // The schema validates; the browser's own checks (type="email") would
        // block the submit before the form can reveal and shake its errors.
        noValidate
        onSubmit={event => {
          event.preventDefault();
          event.stopPropagation();
          if (!canSubmit()) return;

          const meta: FormSubmitMeta = { intent: submitIntentOf(event) };
          void form.handleSubmit(meta);
        }}
        {...props}
      >
        {children}
      </form>
    </FormContext>
  );
}

type FormFieldContextValue = FormFieldState & {
  fieldId: string;
  name: string;
};

const FormFieldContext = React.createContext<FormFieldContextValue | null>(
  null,
);

const FormField = ({
  name,
  render,
}: {
  name: string;
  render: (props: {
    field: AnyFormFieldApi;
    fieldState: FormFieldState;
  }) => React.ReactNode;
}) => {
  const { form, formId, mode } = useFormApi();
  const fieldId = `${formId}-${name}`;
  const submissionAttempts = useSelector(
    form.store,
    state => state.submissionAttempts,
  );

  return (
    <FormFieldPrimitive form={form} name={name}>
      {field => {
        const fieldState = toFormFieldState(field, mode, submissionAttempts);

        return (
          <FormFieldContext value={{ fieldId, name, ...fieldState }}>
            {render({ field: toFormFieldApi(field), fieldState })}
          </FormFieldContext>
        );
      }}
    </FormFieldPrimitive>
  );
};

const formDescriptionIdOf = (name: string) => `${name}-form-item-description`;

const useFormDescriptionId = (): string | undefined => {
  const fieldContext = React.use(FormFieldContext);

  return fieldContext ? formDescriptionIdOf(fieldContext.fieldId) : undefined;
};

const useFormField = () => {
  const fieldContext = React.use(FormFieldContext);

  if (!fieldContext) {
    throw new Error("useFormField should be used within <FormField>");
  }

  const id = fieldContext.fieldId;

  return {
    id: fieldContext.name,
    formItemId: `${id}-form-item`,
    formDescriptionId: formDescriptionIdOf(id),
    formMessageId: `${id}-form-item-message`,
    ...fieldContext,
  };
};

/**
 * Wraps a field's input (its single child element) and gives it the field's
 * `id`, `aria-invalid` and `aria-describedby` (the description, plus the error
 * message while one is shown). Use inside `FormField`.
 */
function FormControl({ children, ...props }: React.ComponentProps<"div">) {
  const { error, formItemId, formDescriptionId, formMessageId } =
    useFormField();

  return useRender({
    props: mergeProps<"div">(
      {
        "aria-describedby": error
          ? `${formDescriptionId} ${formMessageId}`
          : formDescriptionId,
        "aria-invalid": !!error,
        id: formItemId,
      },
      props,
    ),
    render: children as React.ReactElement,
  });
}

/**
 * The field's error messages, once the form's `mode` reveals them; renders
 * nothing otherwise. Duplicate messages are shown once. Use inside `FormField`.
 */
function FormMessage({
  children,
  ...props
}: React.ComponentProps<typeof FieldError>) {
  const { errors, formMessageId } = useFormField();

  return (
    <FieldError errors={errors} id={formMessageId} {...props}>
      {errors.length ? children : null}
    </FieldError>
  );
}

export {
  areFieldErrorsRevealed,
  Form,
  FormControl,
  FormField,
  FormMessage,
  pushFormFieldValue,
  removeFormFieldValue,
  setFormFieldError,
  useFormApi,
  useFormDescriptionId,
  useFormField,
  useFormPendingUpload,
};
