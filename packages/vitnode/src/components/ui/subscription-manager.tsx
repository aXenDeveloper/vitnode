import { Radio } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowsLeftRightIcon,
  CalendarXIcon,
  CheckIcon,
  MinusCircleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useLocale } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import {
  GlidingStepText,
  type StepDirection,
  StepPanels,
  useStepResize,
} from "@/components/step-transition";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { ActionSwapIcon, ActionSwapText } from "./action-swap";
import { Badge } from "./badge";
import { Button } from "./button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "./card";
import { FadeSwap } from "./fade-swap";
import { MovingHighlight } from "./moving-highlight";
import { RadioGroup, RadioGroupItem } from "./radio-group";
import { SlidingNumber } from "./sliding-number";
import { UsageMeter } from "./usage-meter";
import { ValueSwap } from "./value-swap";

/** One plan the member can be on. */
export interface SubscriptionPlan {
  /** Short line under the name, such as what the plan includes. */
  description?: string;
  /** Listed as lost on the last cancel step. */
  features?: readonly string[];
  id: string;
  name: string;
  /** Monthly amount in major currency units. */
  price: number;
  /** Caps the usage meter. Omit or pass null for unlimited. */
  usageLimit?: null | number;
}

/** Localized text. The app locale formats amounts. */
export interface SubscriptionManagerLabels {
  /** Badge while the plan renews. */
  active: string;
  back: string;
  cancelPlan: string;
  changePlan: string;
  /** Announced after the plan changes. */
  changed: (plan: string) => string;
  confirmDescription: string;
  confirmTitle: (plan: string, date: string) => string;
  continue: string;
  /** Badge on the plan the member has now. */
  current: string;
  /** Price change and, when something is due now, the formatted amount. */
  difference: (change: string, due: null | string) => string;
  /** Badge and announcement once the plan is canceled. */
  ends: (date: string) => string;
  keepPlan: string;
  /** Heading over the features that go away. */
  losing: string;
  /** Follows a price, such as "/mo". */
  perMonth: string;
  /** Shown until another plan is picked. */
  pickPlan: string;
  reasonTitle: string;
  renews: (date: string) => string;
  resumePlan: string;
  step: (current: number, total: number) => string;
  switchPlan: string;
  switchTo: (plan: string) => string;
  /** Follows the used amount, such as "of 500". */
  usageLimit: (limit: string) => string;
  usageUnlimited: string;
  /** Under the plan name once it is canceled. */
  until: (date: string) => string;
}

export interface SubscriptionManagerProps {
  canceled?: boolean;
  className?: string;
  /** ISO 4217 code shared by every plan. */
  currency: string;
  /** Amount to pay now for an upgrade, from your billing provider. */
  dueNow?: (plan: SubscriptionPlan) => number;
  labels: SubscriptionManagerLabels;
  /** Runs after the last cancel step. A rejected promise keeps the step open. */
  onCancel: (reason: null | string) => Promise<void> | void;
  /** Runs after a plan is confirmed. A rejected promise keeps the step open. */
  onPlanChange: (planId: string) => Promise<void> | void;
  onResume: () => Promise<void> | void;
  /** The payment method on file, with its own control. */
  payment?: {
    action?: React.ReactNode;
    detail?: string;
    icon: React.ReactNode;
    name: string;
  };
  /** ID of the current plan. */
  plan: string;
  /** Cheapest first. */
  plans: readonly SubscriptionPlan[];
  /** Asked before canceling. Leave out to go straight to the confirmation. */
  reasons?: readonly string[];
  /** Localized renewal date, and the last day once canceled. */
  renewsOn: string;
  title: string;
  usage?: { label: string; used: number };
}

type View = "confirm" | "overview" | "plans" | "reason";

const VIEW_ORDER: Record<View, number> = {
  confirm: 2,
  overview: 0,
  plans: 1,
  reason: 1,
};
const ROLL_DELAY_MS = 120;
const FADE_IN = { delay: 0.08, duration: 0.2 };
const FADE_OUT = { duration: 0.1 };

const Price = ({
  amount,
  className,
  formatter,
  suffix,
}: {
  amount: number;
  className?: string;
  formatter: Intl.NumberFormat;
  suffix: string;
}) => (
  <span className="inline-flex shrink-0 items-baseline">
    <SlidingNumber
      className={cn("font-semibold", className)}
      formatter={formatter}
      value={amount}
    />
    <span className="text-muted-foreground">{suffix}</span>
  </span>
);

const Overview = ({
  canceled,
  formatter,
  labels,
  payment,
  plan,
  previousPlan,
  renewsOn,
  usage,
}: Pick<
  SubscriptionManagerProps,
  "canceled" | "labels" | "payment" | "renewsOn" | "usage"
> & {
  formatter: Intl.NumberFormat;
  plan: SubscriptionPlan;
  previousPlan: SubscriptionPlan;
}) => {
  const number = new Intl.NumberFormat(formatter.resolvedOptions().locale);
  // Arrives with the old plan, then rolls to the new one, so the change shows.
  const [shown, setShown] = React.useState(previousPlan);
  const isSettled = shown.id === plan.id;

  React.useEffect(() => {
    if (isSettled) return;
    const timer = setTimeout(() => setShown(plan), ROLL_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isSettled, plan]);

  const current = isSettled ? plan : shown;
  const limit = current.usageLimit ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-3 text-xl leading-7 font-semibold tracking-tight">
          <ValueSwap className="flex-1" swapKey={current.id}>
            {current.name}
          </ValueSwap>
          <span className="text-sm font-normal tracking-normal">
            <Price
              amount={current.price}
              className="text-xl leading-7 tracking-tight"
              formatter={formatter}
              suffix={labels.perMonth}
            />
          </span>
        </div>
        <ValueSwap
          className="text-muted-foreground w-full leading-relaxed"
          swapKey={canceled ? "until" : "renews"}
        >
          {canceled ? labels.until(renewsOn) : labels.renews(renewsOn)}
        </ValueSwap>
      </div>
      {usage ? (
        <UsageMeter
          label={usage.label}
          limit={limit}
          limitText={
            limit === null ? undefined : labels.usageLimit(number.format(limit))
          }
          size="sm"
          value={usage.used}
          valueText={
            limit === null
              ? labels.usageUnlimited
              : `${number.format(usage.used)} ${labels.usageLimit(number.format(limit))}`
          }
        />
      ) : null}
      {payment ? (
        <div className="flex items-center gap-3 border-t pt-4">
          <span className="bg-foreground/5 text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md [&_svg:not([class*='size-'])]:size-5">
            {payment.icon}
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-medium">{payment.name}</div>
            {payment.detail ? (
              <div className="text-muted-foreground text-xs leading-5">
                {payment.detail}
              </div>
            ) : null}
          </div>
          {payment.action}
        </div>
      ) : null}
    </div>
  );
};

const PlanPicker = ({
  current,
  difference,
  formatter,
  labels,
  onPick,
  picked,
  plans,
  signed,
}: {
  current: SubscriptionPlan;
  difference: string;
  formatter: Intl.NumberFormat;
  labels: SubscriptionManagerLabels;
  onPick: (id: string) => void;
  picked: string;
  plans: readonly SubscriptionPlan[];
  /** Formats a price change with its sign. */
  signed: Intl.NumberFormat;
}) => {
  const id = React.useId();

  return (
    <div className="flex flex-col gap-3">
      <RadioGroup
        aria-label={labels.changePlan}
        className="relative isolate gap-2"
        onValueChange={(value: string) => onPick(value)}
        value={picked}
      >
        <MovingHighlight
          className="border-primary bg-primary/5 rounded-lg border-2"
          selected="label:has([data-checked])"
          slot="plan-highlight"
        />
        {plans.map(plan => (
          <label
            className="ease-fluid border-border flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-200 has-data-checked:border-transparent motion-reduce:transition-none"
            htmlFor={`${id}-${plan.id}`}
            key={plan.id}
          >
            <RadioGroupItem id={`${id}-${plan.id}`} value={plan.id} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium">{plan.name}</span>
                {plan.id === current.id ? (
                  <Badge variant="secondary">{labels.current}</Badge>
                ) : null}
              </span>
              {plan.description ? (
                <span className="text-muted-foreground block text-xs leading-5">
                  {plan.description}
                </span>
              ) : null}
            </span>
            <span className="flex shrink-0 flex-col items-end tabular-nums">
              <span>
                <span className="font-medium">
                  {formatter.format(plan.price)}
                </span>
                <span className="text-muted-foreground">{labels.perMonth}</span>
              </span>
              {plan.price === current.price ? null : (
                <span className="text-muted-foreground text-xs leading-5">
                  {signed.format(plan.price - current.price)}
                  {labels.perMonth}
                </span>
              )}
            </span>
          </label>
        ))}
      </RadioGroup>
      <div aria-live="polite" className="leading-relaxed">
        <GlidingStepText>{difference}</GlidingStepText>
      </div>
    </div>
  );
};

const ReasonPicker = ({
  onPick,
  picked,
  reasons,
  title,
}: {
  onPick: (reason: string) => void;
  picked: null | string;
  reasons: readonly string[];
  title: string;
}) => {
  const id = React.useId();

  return (
    <div className="flex flex-col gap-3">
      <p className="font-medium" id={id}>
        {title}
      </p>
      <RadioGroupPrimitive
        aria-labelledby={id}
        className="flex flex-wrap gap-2"
        onValueChange={(value: null | string) => {
          if (value !== null) onPick(value);
        }}
        value={picked}
      >
        {reasons.map(reason => (
          <Radio.Root
            className="ease-fluid border-border hover:not-data-checked:bg-muted data-checked:border-primary data-checked:bg-primary/10 focus-visible:outline-ring inline-flex min-h-8 cursor-pointer items-center rounded-md border px-3 py-1 transition-[background-color,border-color,scale] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:active:scale-97 motion-reduce:transition-none pointer-coarse:min-h-11"
            key={reason}
            value={reason}
          >
            {reason}
          </Radio.Root>
        ))}
      </RadioGroupPrimitive>
    </div>
  );
};

/**
 * A member's plan with its price, renewal, usage and payment method. Changing
 * the plan and canceling happen in the same card, one step at a time. The host
 * owns the plan, charges and stored cancellation, and brings the text.
 * @example
 * <SubscriptionManager
 *   currency="USD"
 *   labels={labels}
 *   onCancel={cancel}
 *   onPlanChange={changePlan}
 *   onResume={resume}
 *   plan="plus"
 *   plans={plans}
 *   renewsOn="March 31, 2026"
 *   title="Your plan"
 * />
 */
export const SubscriptionManager = ({
  canceled = false,
  className,
  currency,
  dueNow,
  labels,
  onCancel,
  onPlanChange,
  onResume,
  payment,
  plan: planId,
  plans,
  reasons = [],
  renewsOn,
  title,
  usage,
}: SubscriptionManagerProps) => {
  const locale = useLocale();
  const shouldReduceMotion = useReducedMotion();
  const { formatter, signed } = React.useMemo(() => {
    const options = {
      currency,
      style: "currency",
      trailingZeroDisplay: "stripIfInteger",
    } as const;

    return {
      formatter: new Intl.NumberFormat(locale, options),
      signed: new Intl.NumberFormat(locale, {
        ...options,
        signDisplay: "exceptZero",
      }),
    };
  }, [currency, locale]);
  const [{ direction, view }, setStep] = React.useState<{
    direction: StepDirection;
    view: View;
  }>({ direction: "forward", view: "overview" });
  const bodyRef = useStepResize(view, "height");
  const [pickedPlan, setPickedPlan] = React.useState(planId);
  const [reason, setReason] = React.useState<null | string>(null);
  const [isPending, setIsPending] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [previousPlanId, setPreviousPlanId] = React.useState(planId);

  const plan = plans.find(item => item.id === planId) ?? plans[0];
  if (!plan) return null;
  // The plan when the current step opened, so a leaving step doesn't change.
  const previousPlan = plans.find(item => item.id === previousPlanId) ?? plan;
  const picked = plans.find(item => item.id === pickedPlan) ?? plan;
  const hasPicked = picked.id !== previousPlan.id;
  const cancelSteps = reasons.length ? 2 : 1;

  const go = (next: View) => {
    setPreviousPlanId(plan.id);
    setStep({
      direction: VIEW_ORDER[next] < VIEW_ORDER[view] ? "back" : "forward",
      view: next,
    });
  };

  /** Stays on the step when the host rejects, so the member can try again. */
  const run = async (result: Promise<void> | void, done: () => void) => {
    if (result instanceof Promise) {
      setIsPending(true);
      try {
        await result;
      } catch {
        return;
      } finally {
        setIsPending(false);
      }
    }
    done();
  };

  const difference = () => {
    if (!hasPicked) return labels.pickPlan;
    const due = dueNow?.(picked) ?? 0;

    return labels.difference(
      `${signed.format(picked.price - previousPlan.price)}${labels.perMonth}`,
      due > 0 ? formatter.format(due) : null,
    );
  };

  const leave = () => go("overview");
  const steps = {
    confirm: {
      back: reasons.length ? () => go("reason") : leave,
      icon: <CalendarXIcon aria-hidden weight="duotone" />,
      label: labels.cancelPlan,
      onNext: () =>
        void run(onCancel(reason), () => {
          setMessage(labels.ends(renewsOn));
          leave();
        }),
      secondary: labels.keepPlan,
    },
    overview: canceled
      ? {
          back: undefined,
          icon: <ArrowClockwiseIcon aria-hidden />,
          label: labels.resumePlan,
          onNext: () =>
            void run(onResume(), () => setMessage(labels.renews(renewsOn))),
          secondary: null,
        }
      : {
          back: undefined,
          icon: <ArrowsLeftRightIcon aria-hidden />,
          label: labels.changePlan,
          onNext: () => {
            setPickedPlan(plan.id);
            go("plans");
          },
          secondary: labels.cancelPlan,
        },
    plans: {
      back: leave,
      icon: <CheckIcon aria-hidden />,
      label: hasPicked ? labels.switchTo(picked.name) : labels.switchPlan,
      onNext: () =>
        void run(onPlanChange(picked.id), () => {
          setMessage(labels.changed(picked.name));
          leave();
        }),
      secondary: labels.back,
    },
    reason: {
      back: leave,
      icon: <ArrowRightIcon aria-hidden className="rtl:rotate-180" />,
      label: labels.continue,
      onNext: () => go("confirm"),
      secondary: labels.keepPlan,
    },
  };
  const openCancel = () => {
    setReason(null);
    go(reasons.length ? "reason" : "confirm");
  };
  const step = steps[view];
  const isCanceling = view === "confirm" || view === "reason";
  const isDisabled =
    (view === "plans" && !hasPicked) || (view === "reason" && !reason);

  return (
    <MotionFeatures>
      <Card
        className={cn("w-full", className)}
        data-slot="subscription-manager"
        variant="secondary"
      >
        <CardHeader className="flex items-center justify-between">
          <FadeSwap
            swapKey={view === "overview" || view === "plans" ? view : "cancel"}
          >
            {view === "overview" ? (
              <CardTitle render={<h3 />}>{title}</CardTitle>
            ) : (
              <>
                <Button
                  aria-label={labels.back}
                  disabled={isPending}
                  onClick={step.back}
                  size="icon-xs"
                  variant="ghost"
                >
                  <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
                </Button>
                <CardTitle render={<h3 />}>
                  {isCanceling ? labels.cancelPlan : labels.changePlan}
                </CardTitle>
              </>
            )}
          </FadeSwap>
          <FadeSwap
            className="shrink-0 justify-items-end"
            swapKey={
              view === "overview"
                ? canceled
                  ? "ends"
                  : "active"
                : isCanceling
                  ? view
                  : "none"
            }
          >
            {view === "overview" ? (
              <Badge variant={canceled ? "warning" : "success"}>
                {canceled ? labels.ends(renewsOn) : labels.active}
              </Badge>
            ) : isCanceling && cancelSteps > 1 ? (
              <span className="text-muted-foreground tabular-nums">
                {labels.step(view === "reason" ? 1 : 2, cancelSteps)}
              </span>
            ) : null}
          </FadeSwap>
        </CardHeader>
        <CardContent>
          {/* Reaches the panel's edges, so a leaving step isn't cut early. */}
          <div className="-m-4 overflow-clip p-4" ref={bodyRef}>
            <StepPanels direction={direction} step={view}>
              {view === "overview" ? (
                <Overview
                  canceled={canceled}
                  formatter={formatter}
                  labels={labels}
                  payment={payment}
                  plan={plan}
                  previousPlan={shouldReduceMotion ? plan : previousPlan}
                  renewsOn={renewsOn}
                  usage={usage}
                />
              ) : view === "plans" ? (
                <PlanPicker
                  current={previousPlan}
                  difference={difference()}
                  formatter={formatter}
                  labels={labels}
                  onPick={setPickedPlan}
                  picked={picked.id}
                  plans={plans}
                  signed={signed}
                />
              ) : view === "reason" ? (
                <ReasonPicker
                  onPick={setReason}
                  picked={reason}
                  reasons={reasons}
                  title={labels.reasonTitle}
                />
              ) : (
                <div className="flex flex-col gap-4 leading-relaxed">
                  <div className="flex flex-col gap-0.5">
                    <p className="font-medium">
                      {labels.confirmTitle(plan.name, renewsOn)}
                    </p>
                    <p className="text-muted-foreground text-pretty">
                      {labels.confirmDescription}
                    </p>
                  </div>
                  {plan.features?.length ? (
                    <div className="bg-muted/60 flex flex-col gap-2 rounded-lg p-3">
                      <p className="text-muted-foreground text-xs">
                        {labels.losing}
                      </p>
                      <ul className="flex flex-col gap-1.5">
                        {plan.features.map(feature => (
                          <li className="flex items-start gap-2" key={feature}>
                            <MinusCircleIcon
                              aria-hidden
                              className="text-destructive mt-0.5 size-4 shrink-0"
                              weight="duotone"
                            />
                            {feature}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )}
            </StepPanels>
          </div>
        </CardContent>
        <CardFooter className="flex-nowrap justify-end">
          <AnimatePresence initial={false} mode="popLayout">
            {step.secondary === null ? null : (
              <m.div
                animate={{ opacity: 1 }}
                className="flex"
                exit={{ opacity: 0, transition: FADE_OUT }}
                initial={{ opacity: 0 }}
                key="secondary"
                transition={FADE_IN}
              >
                <Button
                  disabled={isPending}
                  onClick={view === "overview" ? openCancel : leave}
                  size="sm"
                  variant="outline"
                >
                  <ActionSwapIcon
                    value={view === "overview" ? "cancel" : "back"}
                  >
                    {view === "overview" ? (
                      <CalendarXIcon aria-hidden weight="duotone" />
                    ) : (
                      <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
                    )}
                  </ActionSwapIcon>
                  <ActionSwapText value={step.secondary}>
                    {step.secondary}
                  </ActionSwapText>
                </Button>
              </m.div>
            )}
          </AnimatePresence>
          <Button
            className="transition-[color,background-color,border-color,scale,filter,opacity]"
            disabled={isDisabled}
            isLoading={isPending}
            onClick={event => {
              // The last cancel button sits where "Continue" was, so the
              // second press of a double click must not reach it.
              if (event.detail < 2) step.onNext();
            }}
            size="sm"
            variant={view === "confirm" ? "destructive" : "default"}
          >
            <ActionSwapIcon value={step.label}>{step.icon}</ActionSwapIcon>
            <ActionSwapText value={step.label}>{step.label}</ActionSwapText>
          </Button>
        </CardFooter>
        <span className="sr-only" role="status">
          {message}
        </span>
      </Card>
    </MotionFeatures>
  );
};
