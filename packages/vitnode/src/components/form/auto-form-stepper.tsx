import type { AnyFormApi } from "@tanstack/react-form";
import type { z } from "zod";

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";

import type { AutoFormApi, ItemAutoFormProps } from "./auto-form";

import { useStepResize } from "../step-transition";
import { Button } from "../ui/button";
import { Card, CardFooter, CardPanel } from "../ui/card";
import { DialogClose, useDialog } from "../ui/dialog";
import { Form, type FormMode } from "../ui/form";
import { SlidingNumber } from "../ui/sliding-number";

type Schema = z.ZodObject<z.ZodRawShape>;

/** One stage of an AutoForm. Give each stage a unique, stable value. */
export interface AutoFormStep<T extends Schema> {
  /** Short instructions below the heading. */
  description?: React.ReactNode;
  /** Panel title. Defaults to the progress label. */
  heading?: React.ReactNode;
  /** Short name shown in the progress list. */
  label: string;
  /** Extra content below the fields, such as a review of the unparsed input. */
  render?: (
    values: z.input<T>,
    edit: (step: string) => void,
  ) => React.ReactNode;
  /** The step name used by field definitions and review links. */
  value: string;
}

const ownsField = <T extends Schema>(
  items: ItemAutoFormProps<T>[],
  name: string,
): boolean =>
  items.some(
    ({ id, children }) =>
      name === id ||
      name.startsWith(`${id}.`) ||
      name.startsWith(`${id}[`) ||
      (!!children && ownsField(children, name)),
  );

// Leave the form-wide submission counter alone. Incrementing it would reveal
// all the untouched fields as soon as the next panel opens.
const validateStep = <T extends Schema>(
  form: AnyFormApi,
  fields: ItemAutoFormProps<T>[],
) => {
  form.validateSync("change");
  const errors = Object.keys(form.state.fieldMeta).filter(
    name =>
      ownsField(fields, name) && form.state.fieldMeta[name]?.errors.length,
  );
  for (const name of errors) {
    form.setFieldMeta(name, previous => ({
      ...previous,
      isBlurred: true,
      isTouched: true,
    }));
  }
  return !errors.length;
};

const StepContent = <T extends Schema>({
  edit,
  form,
  render,
}: {
  edit: (value: string) => void;
  form: AutoFormApi<T>;
  render: NonNullable<AutoFormStep<T>["render"]>;
}) => {
  const values = useSelector(form.store, state => state.values);
  return <>{render(values, edit)}</>;
};

/** The stepped layout used by AutoForm. All fields stay mounted for final validation. */
export const AutoFormStepper = <T extends Schema>({
  active,
  children,
  disabled,
  fields,
  form,
  formProps,
  mode,
  onChange,
  onInvalid,
  renderField,
  steps,
  submit,
}: {
  active?: string;
  children: React.ReactNode;
  disabled: boolean;
  fields: ItemAutoFormProps<T>[];
  form: AutoFormApi<T>;
  formProps: Omit<React.ComponentProps<typeof Form>, "form" | "mode">;
  mode: FormMode;
  onChange: (value: string) => void;
  onInvalid: (panel: HTMLElement | null) => void;
  renderField: (item: ItemAutoFormProps<T>) => React.ReactNode;
  steps: AutoFormStep<T>[];
  submit: React.ReactNode;
}) => {
  const t = useTranslations("core.global");
  const { setIsDirty } = useDialog();
  const busy = useSelector(form.store, state => state.isSubmitting);
  const index = Math.max(
    0,
    steps.findIndex(step => step.value === active),
  );
  const current = steps[index];
  const last = index === steps.length - 1;
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef(current.value);
  const pointer = useRef(false);
  const [motion, setMotion] = useState({ animated: false, key: 0, from: "" });
  const box = useStepResize(String(motion.key), "height");
  const [attempted, setAttempted] = useState<string>();
  const groups = steps.map(step =>
    fields.filter(item => (item.step ?? steps[0].value) === step.value),
  );

  useLayoutEffect(() => {
    if (previous.current === current.value) return;
    previous.current = current.value;
    panel.current?.querySelector("h3")?.focus();
  }, [current.value]);

  const move = (next: number) => {
    if (form.state.isSubmitting || !steps[next] || next === index) return;
    const animated = pointer.current;
    setMotion(state => ({
      animated,
      key: state.key + Number(animated),
      from: current.value,
    }));
    onChange(steps[next].value);
  };
  const edit = (value: string) => {
    const target = steps.findIndex(step => step.value === value);
    if (target < index) move(target);
  };

  return (
    <Form
      {...formProps}
      form={form}
      mode={
        mode === "onSubmit" && attempted === current.value ? "onTouched" : mode
      }
      onSubmitCapture={event => {
        formProps.onSubmitCapture?.(event);
        // Includes implicit Enter and requestSubmit(), even with a custom submitter.
        if (
          !event.defaultPrevented &&
          !form.state.isSubmitting &&
          last &&
          !disabled
        )
          return;
        event.stopPropagation();
        if (event.defaultPrevented) return;
        event.preventDefault();
        if (last || form.state.isSubmitting) return;

        if (validateStep(form, groups[index])) {
          move(index + 1);
        } else {
          setAttempted(current.value);
          requestAnimationFrame(() => onInvalid(panel.current));
        }
      }}
    >
      <Card
        className="@container/steps w-full"
        onClickCapture={event => {
          pointer.current = event.detail > 0;
        }}
        onKeyDownCapture={() => {
          pointer.current = false;
        }}
        variant="secondary"
      >
        <CardPanel>
          <div className="px-4 py-3">
            <div
              className="text-muted-foreground text-center font-medium wrap-anywhere @min-[26.25rem]/steps:sr-only"
              role="status"
            >
              {t.rich("stepper.progress", {
                current: () =>
                  motion.animated ? (
                    <SlidingNumber value={index + 1} />
                  ) : (
                    index + 1
                  ),
                total: steps.length,
              })}{" "}
              · {current.label}
            </div>
            <ol className="hidden list-none items-start @min-[26.25rem]/steps:flex">
              {steps.map(({ label, value }, position) => {
                const done = position < index;
                const selected = position === index;
                return (
                  <li
                    aria-current={selected ? "step" : undefined}
                    className="grid min-w-0 flex-1 grid-cols-2"
                    key={value}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "col-start-1 row-start-1 mt-3.5 h-0.5",
                        position > 0 &&
                          (position <= index ? "bg-primary" : "bg-border"),
                        motion.animated && "transition-colors duration-200",
                      )}
                    />
                    <button
                      className={cn(
                        "focus-visible:outline-ring z-1 col-span-full col-start-1 row-start-1 grid justify-items-center gap-1.5 rounded-md font-medium wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2",
                        done &&
                          "cursor-pointer underline-offset-4 hover:underline",
                        position > index && "text-muted-foreground",
                      )}
                      disabled={!done || busy}
                      onClick={() => move(position)}
                      type="button"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "ring-card grid size-7 place-items-center rounded-full text-sm ring-4",
                          position <= index
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground",
                          motion.animated && "transition-colors duration-200",
                        )}
                      >
                        <span
                          className={cn(
                            "col-start-1 row-start-1",
                            done && "opacity-0",
                            motion.animated &&
                              "transition-opacity duration-150",
                          )}
                        >
                          {position + 1}
                        </span>
                        <CheckIcon
                          className={cn(
                            "col-start-1 row-start-1 size-4",
                            !done && "opacity-0 motion-safe:scale-75",
                            motion.animated &&
                              "ease-fluid transition-[opacity,scale] duration-200",
                          )}
                        />
                      </span>
                      {label}
                    </button>
                    <span
                      aria-hidden
                      className={cn(
                        "col-start-2 row-start-1 mt-3.5 h-0.5",
                        position < steps.length - 1 &&
                          (done ? "bg-primary" : "bg-border"),
                        motion.animated && "transition-colors duration-200",
                      )}
                    />
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="relative overflow-clip" ref={box}>
            {steps.map((step, position) => {
              const selected = position === index;
              return (
                <div
                  aria-hidden={!selected || undefined}
                  className={cn(
                    "p-4",
                    !selected &&
                      "pointer-events-none absolute inset-x-0 top-0 opacity-0",
                    motion.animated &&
                      "ease-fluid transition-[translate,opacity] duration-100 motion-reduce:transition-opacity",
                    motion.animated &&
                      selected &&
                      "delay-100 duration-200 motion-reduce:delay-0",
                    position < index &&
                      "motion-safe:-translate-x-4 rtl:motion-safe:translate-x-4",
                    position > index &&
                      "motion-safe:translate-x-4 rtl:motion-safe:-translate-x-4",
                  )}
                  data-autoform-step={step.value}
                  inert={!selected || busy}
                  key={step.value}
                  ref={selected ? panel : undefined}
                >
                  <div className="flex flex-col gap-6 [&>[data-layout=split]:nth-child(2)]:border-t-0 [&>[data-layout=split]:nth-child(2)]:pt-0">
                    <div className="flex flex-col gap-1 text-center">
                      <h3
                        className="focus-visible:outline-ring scroll-mt-24 rounded-sm text-lg font-semibold text-balance focus-visible:outline-2 focus-visible:outline-offset-2"
                        tabIndex={-1}
                      >
                        {step.heading ?? step.label}
                      </h3>
                      {step.description && (
                        <p className="text-muted-foreground leading-relaxed text-pretty">
                          {step.description}
                        </p>
                      )}
                    </div>
                    {groups[position].map(renderField)}
                    {step.render &&
                      (selected ||
                        (motion.animated && motion.from === step.value)) && (
                        <StepContent
                          edit={edit}
                          form={form}
                          render={step.render}
                        />
                      )}
                  </div>
                </div>
              );
            })}
          </div>
          {children}
        </CardPanel>
        <CardFooter className="bg-muted text-foreground sticky bottom-(--mobile-nav-offset,0px) z-10 block rounded-b-lg pb-[max(--spacing(2),env(safe-area-inset-bottom))] text-sm in-[[role=dialog]]:bottom-0">
          <div className="flex flex-wrap items-center gap-2">
            {setIsDirty && (
              <DialogClose
                render={
                  <Button disabled={busy} type="button" variant="ghost">
                    {t("cancel")}
                  </Button>
                }
              />
            )}
            {index > 0 && (
              <Button
                disabled={busy}
                onClick={() => move(index - 1)}
                type="button"
                variant="outline"
              >
                <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
                {t("stepper.back")}
              </Button>
            )}
            <div className="ms-auto max-w-full">
              {last ? (
                submit
              ) : (
                <Button disabled={busy} type="submit">
                  <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
                  {t("stepper.continue")}
                </Button>
              )}
            </div>
          </div>
        </CardFooter>
      </Card>
    </Form>
  );
};
