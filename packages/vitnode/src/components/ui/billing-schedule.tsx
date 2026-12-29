import {
  ArrowRightIcon,
  PercentIcon,
  PlusIcon,
  RepeatIcon,
  StackIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useLocale } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { ENTER_EASE } from "@/lib/motion";

import { Button } from "./button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "./card";
import { DatePicker } from "./date-picker";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { NumberField, NumberFieldInput } from "./number-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";
import { SlidingNumber } from "./sliding-number";
import { TooltipWithContent } from "./tooltip";
import { ValueSwap } from "./value-swap";

const durations = [0, 1, 3, 6, 12] as const;
const frequencies = ["once", "monthly", "quarterly", "yearly"] as const;
const timings = ["advance", "arrears"] as const;
const monthsPerCharge = { monthly: 1, quarterly: 3, yearly: 12 };
const dateFormat = { day: "numeric", month: "short", year: "numeric" } as const;

type Duration = (typeof durations)[number];
type Frequency = (typeof frequencies)[number];
type Timing = (typeof timings)[number];

/** A catalog entry or an independently editable copy in the current phase. */
export interface BillingScheduleProduct {
  /** Stable identifier, unique within the catalog and the phase. */
  id: string;
  /** Product name shown in the menu and the schedule. */
  name: string;
  /** Nonnegative amount per charge in major currency units. */
  price: number;
  /** How often the price is charged. */
  repeats: Frequency;
  /** Only advance charges contribute to the first invoice estimate. */
  timing: Timing;
}

/** One editable phase. Omit an adjustment to leave its row closed. */
export interface BillingScheduleValue {
  /** Phase-wide percentage from 0 to 100. */
  discount?: number;
  /** Length in months. Zero means a milestone with one charge per item. */
  duration: Duration;
  /** Selected products, in display order. */
  items: readonly BillingScheduleProduct[];
  /** Lower bound on the discounted phase total in major currency units. */
  minimum?: number;
  /** First day of the phase in local calendar time. */
  startDate: Date;
}

/** Localized controls and captions. The app locale formats amounts and dates. */
export interface BillingScheduleLabels {
  /** Action to add a phase discount. */
  addDiscount: string;
  /** Action to add a minimum commitment. */
  addMinimum: string;
  /** Product picker trigger. */
  addProduct: string;
  /** Discount row title. */
  discount: string;
  /** Duration field label. */
  duration: string;
  /** Labels by month count, including the milestone at zero. */
  durations: Record<Duration, string>;
  /** Advance invoice caption. */
  firstInvoice: string;
  /** Repeat menu labels. */
  frequencies: Record<Frequency, string>;
  /** Minimum commitment row title. */
  minimum: string;
  /** Shown when the minimum raises the phase total. */
  minimumApplies: string;
  /** Product name column. */
  name: string;
  /** Total for all charges in the phase. */
  phaseTotal: string;
  /** Editable price label. */
  price: string;
  /** Accessible removal action for the given product or adjustment. */
  remove: (name: string) => string;
  /** Frequency column. */
  repeats: string;
  /** Calendar field label. */
  startDate: string;
  /** Billing timing field label. */
  timing: string;
  /** Labels for advance and arrears billing. */
  timings: Record<Timing, string>;
  /** Price suffixes, e.g. “month” for monthly charges. */
  units: Record<Frequency, string>;
  /** Scope of the discount and minimum. */
  wholePhase: string;
}

/** Inputs for the controlled billing phase editor. */
export interface BillingScheduleProps {
  /** Additional classes on the outer frame. */
  className?: string;
  /** ISO 4217 currency code shared by every product. */
  currency: string;
  /** Initial percentage when adding a discount. Defaults to 10. */
  defaultDiscount?: number;
  /** Initial amount when adding a minimum. Defaults to zero. */
  defaultMinimum?: number;
  /** Localized labels for the editor. */
  labels: BillingScheduleLabels;
  /** Receives the complete phase after each edit. */
  onChange: (value: BillingScheduleValue) => void;
  /** Phase name beside the date range. */
  phase: string;
  /** Product choices. Each can appear once in the phase. */
  products: readonly BillingScheduleProduct[];
  /** Heading in the outer frame. */
  title: string;
  /** Current phase, owned by the caller. */
  value: BillingScheduleValue;
}

const phaseEnd = (date: Date, months: number) => {
  // Inclusive end. Clamp to the last day when the target month is shorter.
  const month = date.getMonth() + months;
  const lastDay = new Date(date.getFullYear(), month + 1, 0).getDate();
  return new Date(
    date.getFullYear(),
    month,
    Math.min(date.getDate() - 1, lastDay),
  );
};

const estimate = ({
  items,
  discount = 0,
  duration,
  minimum = 0,
}: BillingScheduleValue) => {
  let first = 0;
  let total = 0;
  for (const { price, repeats, timing } of items) {
    if (timing === "advance") first += price;
    const count =
      repeats === "once" || !duration
        ? 1
        : Math.ceil(duration / monthsPerCharge[repeats]);
    total += price * count;
  }
  const factor = (100 - discount) / 100;
  const discounted = total * factor;
  return {
    first: first * factor,
    total: Math.max(discounted, minimum),
    minimumApplies: minimum > discounted,
  };
};

const Choice = <T extends number | string>({
  label,
  options,
  labels,
  value,
  onChange,
  inline,
  children,
}: {
  children?: React.ReactNode;
  inline?: boolean;
  label: string;
  labels: Record<T, string>;
  onChange: (value: T) => void;
  options: readonly T[];
  value: T;
}) => (
  <Select
    items={options.map(option => ({ value: option, label: labels[option] }))}
    onValueChange={next => {
      const match = options.find(option => option === next);
      if (match !== undefined) onChange(match);
    }}
    value={value}
  >
    <SelectTrigger
      aria-label={label}
      className={
        inline
          ? "hover:bg-muted hover:text-foreground gap-1 border-transparent bg-transparent shadow-none data-[size=sm]:h-7 data-[size=sm]:px-1 pointer-coarse:data-[size=sm]:h-11"
          : "w-full"
      }
      size={inline ? "sm" : "default"}
    >
      {children}
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {options.map(option => (
        <SelectItem key={option} value={option}>
          {labels[option]}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

const rowGrid =
  "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 @[28rem]/billing:grid-cols-[minmax(0,1fr)_7.5rem_11rem_2rem]";

const ScheduleRow = ({
  children,
  remove,
  onRemove,
}: {
  children: React.ReactNode;
  onRemove: () => void;
  remove: string;
}) => {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const closed = reduced
    ? { opacity: 0 }
    : { gridTemplateRows: "0fr", opacity: 0 };
  return (
    <m.div
      animate={{ gridTemplateRows: "1fr", opacity: 1 }}
      className="grid grid-cols-1"
      exit={{ ...closed, transition: { duration: 0.15, ease: ENTER_EASE } }}
      inert={!present}
      initial={closed}
      transition={{ duration: 0.2, ease: ENTER_EASE }}
    >
      <div className="min-h-0 overflow-hidden">
        <div className={cn(rowGrid, "group/row min-h-14 border-b py-1.5")}>
          {children}
          <TooltipWithContent text={remove}>
            <Button
              aria-label={remove}
              className="col-start-2 row-start-1 @[28rem]/billing:col-start-4 pointer-fine:opacity-0 pointer-fine:group-focus-within/row:opacity-100 pointer-fine:group-hover/row:opacity-100"
              onClick={onRemove}
              size="icon-sm"
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
          </TooltipWithContent>
        </div>
      </div>
    </m.div>
  );
};

const Amount = ({
  label,
  value,
  onChange,
  format,
  suffix,
  max,
}: {
  format?: Intl.NumberFormatOptions;
  label: string;
  max?: number;
  onChange: (amount: number) => void;
  suffix?: string;
  value: number;
}) => (
  <div className="col-span-full flex w-full max-w-44 min-w-0 items-center gap-1 @[28rem]/billing:col-span-1">
    <NumberField
      className="w-fit @[28rem]/billing:w-full"
      format={format}
      max={max}
      min={0}
      onValueChange={next => onChange(next ?? 0)}
      value={value}
    >
      <NumberFieldInput
        aria-label={label}
        className="hover:bg-muted focus-visible:outline-ring field-sizing-content h-7 max-w-full min-w-[3ch] flex-none rounded-sm px-1 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 @[28rem]/billing:w-full @[28rem]/billing:text-end pointer-coarse:h-11"
      />
    </NumberField>
    {suffix && (
      <span className="text-muted-foreground max-w-1/2 shrink-0 text-xs">
        {suffix}
      </span>
    )}
  </div>
);

/**
 * Edits one billing phase and previews the first invoice and phase total.
 * Each started repeat period counts as a full charge. The minimum applies
 * only to the discounted phase total. All changes stay with the caller.
 *
 * @example
 * ```tsx
 * <BillingSchedule title="Billing schedule" phase="Launch" currency="USD"
 *   products={catalog} labels={labels} value={phase} onChange={setPhase} />
 * ```
 */
export const BillingSchedule = ({
  className,
  currency,
  defaultDiscount = 10,
  defaultMinimum = 0,
  labels,
  onChange,
  phase,
  products,
  title,
  value,
}: BillingScheduleProps) => {
  const locale = useLocale();
  const money = React.useMemo(
    () => new Intl.NumberFormat(locale, { style: "currency", currency }),
    [currency, locale],
  );
  const format = React.useMemo(
    () => ({ style: "currency", currency }) as const,
    [currency],
  );
  const dates = React.useMemo(
    () => new Intl.DateTimeFormat(locale, dateFormat),
    [locale],
  );
  const { duration, items, startDate } = value;
  const end = duration
    ? dates.format(phaseEnd(startDate, duration))
    : labels.durations[0];
  const start = dates.format(startDate);
  const { first, total, minimumApplies } = estimate(value);
  const selected = new Set(items.map(item => item.id));
  const available = products.filter(product => !selected.has(product.id));
  const update = (patch: Partial<BillingScheduleValue>) =>
    onChange({ ...value, ...patch });
  const edit = (id: string, patch: Partial<BillingScheduleProduct>) =>
    update({
      items: items.map(item => (item.id === id ? { ...item, ...patch } : item)),
    });
  const addRef = React.useRef<HTMLButtonElement>(null);
  const discountRef = React.useRef<HTMLButtonElement>(null);
  const minimumRef = React.useRef<HTMLButtonElement>(null);

  return (
    <Card
      className={cn("@container/billing w-full", className)}
      size="sm"
      variant="secondary"
    >
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-medium">{phase}</span>
          <div className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-1.5 tabular-nums">
            <ValueSwap swapKey={start}>{start}</ValueSwap>
            <ArrowRightIcon
              aria-hidden
              className="size-3.5 shrink-0 rtl:rotate-180"
            />
            <ValueSwap swapKey={end}>{end}</ValueSwap>
          </div>
        </div>

        <div className="bg-muted text-foreground grid grid-cols-1 gap-3 rounded-lg p-2.5 @[25rem]/billing:grid-cols-2">
          <div className="grid min-w-0 grid-cols-1 gap-1.5">
            <span>{labels.startDate}</span>
            <DatePicker
              aria-label={labels.startDate}
              dateFormat={dateFormat}
              onChange={date => {
                if (date) update({ startDate: date });
              }}
              value={startDate}
            />
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-1.5">
            <span>{labels.duration}</span>
            <Choice
              label={labels.duration}
              labels={labels.durations}
              onChange={next => update({ duration: next })}
              options={durations}
              value={duration}
            />
          </div>
        </div>
        <div>
          <div
            aria-hidden
            className={cn(
              rowGrid,
              "text-muted-foreground hidden border-b pb-2 @[28rem]/billing:grid",
            )}
          >
            <span>{labels.name}</span>
            <span>{labels.repeats}</span>
            <span className="text-end">{labels.price}</span>
          </div>
          <MotionFeatures>
            <AnimatePresence initial={false}>
              {items.map(item => (
                <ScheduleRow
                  key={`product-${item.id}`}
                  onRemove={() => {
                    update({
                      items: items.filter(row => row.id !== item.id),
                    });
                    requestAnimationFrame(() => addRef.current?.focus());
                  }}
                  remove={labels.remove(item.name)}
                >
                  <span className="min-w-0 font-medium">{item.name}</span>
                  <Choice
                    inline
                    label={`${item.name} · ${labels.repeats}`}
                    labels={labels.frequencies}
                    onChange={repeats => edit(item.id, { repeats })}
                    options={frequencies}
                    value={item.repeats}
                  >
                    <RepeatIcon aria-hidden className="text-muted-foreground" />
                  </Choice>
                  <div className="col-span-full grid min-w-0 grid-cols-1 justify-items-start @[28rem]/billing:col-span-1 @[28rem]/billing:justify-items-end">
                    <Amount
                      format={format}
                      label={`${item.name} · ${labels.price}`}
                      onChange={price => edit(item.id, { price })}
                      suffix={`/ ${labels.units[item.repeats]}`}
                      value={item.price}
                    />
                    <div className="text-muted-foreground max-w-full min-w-0">
                      <Choice
                        inline
                        label={`${item.name} · ${labels.timing}`}
                        labels={labels.timings}
                        onChange={timing => edit(item.id, { timing })}
                        options={timings}
                        value={item.timing}
                      />
                    </div>
                  </div>
                </ScheduleRow>
              ))}
              {(["discount", "minimum"] as const).map(kind => {
                const amount = value[kind];
                if (amount === undefined) return null;
                const discount = kind === "discount";
                const scope =
                  !discount && minimumApplies
                    ? labels.minimumApplies
                    : labels.wholePhase;
                return (
                  <ScheduleRow
                    key={kind}
                    onRemove={() => {
                      update({ [kind]: undefined });
                      requestAnimationFrame(() =>
                        (discount ? discountRef : minimumRef).current?.focus(),
                      );
                    }}
                    remove={labels.remove(labels[kind])}
                  >
                    <span className="flex items-center gap-1.5">
                      {discount ? (
                        <PercentIcon aria-hidden className="size-4" />
                      ) : (
                        <StackIcon
                          aria-hidden
                          className="size-4"
                          weight="duotone"
                        />
                      )}
                      {labels[kind]}
                    </span>
                    <span
                      aria-live={discount ? undefined : "polite"}
                      className="text-muted-foreground text-xs"
                    >
                      <ValueSwap swapKey={scope}>{scope}</ValueSwap>
                    </span>
                    <Amount
                      format={discount ? undefined : format}
                      label={labels[kind]}
                      max={discount ? 100 : undefined}
                      onChange={next => update({ [kind]: next })}
                      suffix={discount ? "%" : undefined}
                      value={amount}
                    />
                  </ScheduleRow>
                );
              })}
            </AnimatePresence>
          </MotionFeatures>
        </div>
        <div className="bg-muted text-foreground flex flex-col flex-wrap gap-2 rounded-lg p-2.5 @[28rem]/billing:flex-row">
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={!available.length}
              render={
                <Button
                  className="@[28rem]/billing:me-auto"
                  ref={addRef}
                  variant="outline"
                >
                  <PlusIcon aria-hidden />
                  {labels.addProduct}
                </Button>
              }
            />
            <DropdownMenuContent align="start" className="w-56">
              {available.map(product => (
                <DropdownMenuItem
                  key={product.id}
                  onClick={() => update({ items: [...items, product] })}
                >
                  <span className="flex min-w-0 flex-col">
                    {product.name}
                    <span className="text-muted-foreground text-xs">
                      {money.format(product.price)} ·{" "}
                      {labels.frequencies[product.repeats]}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            disabled={value.discount !== undefined}
            onClick={() => update({ discount: defaultDiscount })}
            ref={discountRef}
            variant="outline"
          >
            <PercentIcon aria-hidden />
            {labels.addDiscount}
          </Button>
          <Button
            disabled={value.minimum !== undefined}
            onClick={() => update({ minimum: defaultMinimum })}
            ref={minimumRef}
            variant="outline"
          >
            <StackIcon aria-hidden weight="duotone" />
            {labels.addMinimum}
          </Button>
        </div>
      </CardContent>
      <CardFooter
        aria-atomic
        aria-live="polite"
        className="justify-between gap-x-3 gap-y-1 text-sm"
      >
        <div className="flex flex-wrap items-center gap-2">
          {labels.firstInvoice}
          <SlidingNumber
            className="text-foreground font-medium"
            formatter={money}
            value={first}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {labels.phaseTotal}
          <SlidingNumber
            className="text-foreground font-medium"
            formatter={money}
            value={total}
          />
        </div>
      </CardFooter>
    </Card>
  );
};
