import type { TypeNode } from "fumadocs-ui/components/type-table";

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { Input } from "@vitnode/core/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";
import { Switch } from "@vitnode/core/components/ui/switch";
import { cn } from "cn";
import React from "react";

import { JsxCodeBlock, type JsxNode } from "./jsx-code";

export type PlaygroundValues = Record<string, unknown>;

/** What a custom control gets to read and change the playground's values. */
export interface PlaygroundControlContext<V extends PlaygroundValues> {
  id: string;
  set: (patch: Partial<V>) => void;
  values: V;
}

/**
 * How a props-table row edits its prop. `select` options default to the
 * literals of the row's documented `type` (`"a" | "b"`).
 */
export type PlaygroundControl<V extends PlaygroundValues> = (
  | { kind: "boolean" }
  | {
      kind: "custom";
      render: (context: PlaygroundControlContext<V>) => React.ReactNode;
    }
  | { kind: "number"; max?: number; min?: number; step?: number }
  | {
      kind: "select";
      options?: readonly string[];
      /** Keeps the row's type, for `options` that only stand for real values. */
      showType?: boolean;
    }
  | { kind: "text"; placeholder?: string }
) & {
  /** Disables the control while the other values make the prop moot. */
  disabled?: (values: V) => boolean;
};

/** Defines one component's playground: its controls, presets, preview and code. */
export interface PlaygroundDefinition<V extends PlaygroundValues> {
  /** Generated code for the current values. */
  code: (values: V) => JsxNode | JsxNode[];
  /** Controls by documented prop name; rows without one show their type only. */
  controls: Record<string, PlaygroundControl<V>>;
  /** Values the playground starts from and resets to. */
  initial: V;
  /** Ready-made combinations shown under the preview; clicking one loads it. */
  presets?: { label: string; values: Partial<V> }[];
  /** Values every preset renders with, such as a smaller `size`. */
  presetValues?: Partial<V>;
  /**
   * The live preview. `set` lets the preview change the values itself, such
   * as a pagination link moving the current page; presets get a no-op.
   */
  render: (values: V, set: (patch: Partial<V>) => void) => React.ReactNode;
  /** Let Reset remount components that keep internal state, such as a filter or a draft. */
  resetPreview?: boolean;
  /** Classes for the preview area, such as a taller `min-h-*`. */
  stageClassName?: string;
}

/** The props of an MDX `<Playground>`: the same `type` object a `TypeTable` takes. */
export interface PlaygroundProps {
  type: Record<string, TypeNode>;
}

/** Drops a value equal to the prop's default, for generated code. */
export const unlessDefault = <T,>(value: T, fallback: T): T | undefined =>
  value === fallback ? undefined : value;

const literalOptions = (type: React.ReactNode) => {
  if (typeof type !== "string") return [];
  const options = type
    .split("|")
    .map(part => part.trim().replace(/^['"`]|['"`]$/g, ""));

  return options.every(option => /^[\w.-]+$/.test(option)) ? options : [];
};

const Description = ({ children }: { children: React.ReactNode }) => (
  <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
    {typeof children === "string"
      ? children.split("`").map((part, index) =>
          index % 2 ? (
            <code
              className="bg-muted text-foreground rounded px-1 py-0.5 font-mono text-xs"
              // Parts of one sentence never reorder.
              // oxlint-disable-next-line react/no-array-index-key
              key={index}
            >
              {part}
            </code>
          ) : (
            part
          ),
        )
      : children}
  </p>
);

/** A select of literal values, for playground controls. */
export const PlaygroundSelect = ({
  "aria-label": ariaLabel,
  disabled,
  id,
  onChange,
  options,
  value,
}: {
  /** Names a select that is not the row's main control. */
  "aria-label"?: string;
  disabled?: boolean;
  id: string;
  onChange: (value: string) => void;
  options: readonly string[];
  value: string;
}) => (
  <Select
    disabled={disabled}
    onValueChange={next => {
      if (typeof next === "string") onChange(next);
    }}
    value={value}
  >
    <SelectTrigger
      aria-label={ariaLabel}
      className="w-full max-w-64 font-mono"
      id={id}
    >
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {options.map(option => (
        <SelectItem className="font-mono" key={option} value={option}>
          {option}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

/** A text input, for playground controls. */
export const PlaygroundText = ({
  className,
  disabled,
  id,
  onChange,
  placeholder,
  value,
}: {
  className?: string;
  disabled?: boolean;
  id: string;
  onChange: (value: string) => void;
  placeholder?: string;
  value: string;
}) => (
  <Input
    autoComplete="off"
    className={cn("max-w-80", className)}
    disabled={disabled}
    id={id}
    onChange={event => onChange(event.target.value)}
    placeholder={placeholder}
    spellCheck={false}
    value={value}
  />
);

const asText = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

const RowControl = <V extends PlaygroundValues>({
  control,
  id,
  name,
  options,
  set,
  values,
}: {
  control: PlaygroundControl<V>;
  id: string;
  name: string;
  options: readonly string[];
  set: (patch: Partial<V>) => void;
  values: V;
}): React.ReactNode => {
  const disabled = control.disabled?.(values) ?? false;
  const update = (value: unknown) => set({ [name]: value } as Partial<V>);

  switch (control.kind) {
    case "boolean":
      return (
        <Switch
          checked={Boolean(values[name])}
          disabled={disabled}
          id={id}
          onCheckedChange={update}
        />
      );
    case "custom":
      return control.render({ id, set, values });
    case "number":
      return (
        <Input
          className="max-w-32 tabular-nums"
          disabled={disabled}
          id={id}
          inputMode="decimal"
          max={control.max}
          min={control.min}
          onChange={event => {
            const next = event.target.valueAsNumber;
            if (!Number.isNaN(next)) update(next);
          }}
          step={control.step}
          type="number"
          value={asText(values[name])}
        />
      );
    case "select":
      return (
        <PlaygroundSelect
          disabled={disabled}
          id={id}
          onChange={update}
          options={control.options ?? options}
          value={asText(values[name])}
        />
      );
    case "text":
      return (
        <PlaygroundText
          disabled={disabled}
          id={id}
          onChange={update}
          placeholder={control.placeholder}
          value={asText(values[name])}
        />
      );
  }
};

// A preset is a still picture: nothing inside it may change the values.
const ignorePresetChange = () => undefined;

const matches = <V extends PlaygroundValues>(values: V, preset: Partial<V>) =>
  Object.entries(preset).every(([key, value]) => values[key] === value);

const PlaygroundShell = <V extends PlaygroundValues>({
  definition,
  type,
}: PlaygroundProps & { definition: PlaygroundDefinition<V> }) => {
  const [revision, resetPreview] = React.useReducer((value: number) => value + 1, 0);
  const [values, setValues] = React.useState(definition.initial);
  const set = React.useCallback(
    (patch: Partial<V>) => setValues(prev => ({ ...prev, ...patch })),
    [],
  );
  const idPrefix = React.useId();
  const changed = Object.entries(definition.initial).some(
    ([key, value]) => values[key] !== value,
  );

  return (
    <div className="not-prose @container flex flex-col gap-3">
      <div className="docs-stage overflow-hidden rounded-xl border">
        <div
          className={cn(
            "flex min-h-72 items-center justify-center-safe overflow-x-auto p-3 *:max-w-full sm:p-6",
            definition.stageClassName,
          )}
        >
          <React.Fragment key={revision}>
            {definition.render(values, set)}
          </React.Fragment>
        </div>
        {definition.presets?.length ? (
          <div
            aria-label="Presets"
            className="bg-background/60 flex flex-wrap items-center justify-center gap-2 border-t px-4 py-4"
            role="group"
          >
            {definition.presets.map(preset => {
              const active = matches(values, preset.values);
              return (
                <div
                  aria-label={preset.label}
                  aria-pressed={active}
                  className={cn(
                    "focus-visible:outline-ring cursor-pointer rounded-lg p-0.5 outline-2 outline-offset-1 outline-transparent focus-visible:outline-solid",
                    active && "outline-ring outline-dashed",
                  )}
                  key={preset.label}
                  onClick={() => set(preset.values)}
                  onKeyDown={event => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    set(preset.values);
                  }}
                  role="button"
                  tabIndex={0}
                >
                  {/* The preset is a picture of the component: its own controls stay out of reach. */}
                  <div className="pointer-events-none" inert>
                    {definition.render(
                      {
                        ...definition.initial,
                        ...preset.values,
                        ...definition.presetValues,
                      },
                      ignorePresetChange,
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
      <JsxCodeBlock code={definition.code(values)} />
      <Card variant="secondary">
        <div className="flex min-h-10 items-center justify-between gap-3 ps-3 pe-1">
          <span className="text-sm font-medium">Props</span>
          <Button
            disabled={!changed && !definition.resetPreview}
            focusableWhenDisabled
            onClick={() => {
              setValues(definition.initial);
              if (definition.resetPreview) resetPreview();
            }}
            size="sm"
            variant="ghost"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            Reset
          </Button>
        </div>
        <CardPanel>
          {Object.entries(type).map(([name, node]) => {
            const control = definition.controls[name];
            const id = `${idPrefix}-${name}`;
            return (
              <div
                className="grid gap-x-6 gap-y-2 px-4 py-3.5 @xl:grid-cols-[11rem_1fr]"
                key={name}
              >
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  {control ? (
                    <label
                      className="font-mono text-sm font-medium wrap-anywhere"
                      htmlFor={id}
                    >
                      {name}
                    </label>
                  ) : (
                    <span className="font-mono text-sm font-medium wrap-anywhere">
                      {name}
                    </span>
                  )}
                  {node.required ? (
                    <span className="text-destructive font-mono text-xs">
                      required
                    </span>
                  ) : null}
                  {node.default !== undefined ? (
                    <span className="text-muted-foreground font-mono text-xs">
                      = {node.default}
                    </span>
                  ) : null}
                </div>
                <div className="flex min-w-0 flex-col gap-2">
                  {node.description ? (
                    <Description>{node.description}</Description>
                  ) : null}
                  {/* A select lists the literals and a switch says boolean, so their type would repeat it. */}
                  {(control?.kind === "select" && !control.showType) ||
                  control?.kind === "boolean" ? null : (
                    <span className="text-muted-foreground font-mono text-xs break-words">
                      {node.type}
                    </span>
                  )}
                  {control ? (
                    <RowControl
                      control={control}
                      id={id}
                      name={name}
                      options={literalOptions(node.type)}
                      set={set}
                      values={values}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </CardPanel>
      </Card>
    </div>
  );
};

/**
 * Turns a playground definition into the component an MDX `<Playground>`
 * renders. The page passes the props table's data, so the props stay in the
 * MDX text that `.md` and `llms.txt` serve.
 *
 * @example
 * export default definePlayground({
 *   initial: { variant: 'default', children: 'New' },
 *   controls: { variant: { kind: 'select' }, children: { kind: 'text' } },
 *   render: (values) => <Badge variant={values.variant}>{values.children}</Badge>,
 *   code: (values) => ({ name: 'Badge', props: { variant: values.variant }, children: [values.children] }),
 * })
 */
export const definePlayground =
  <V extends PlaygroundValues>(definition: PlaygroundDefinition<V>) =>
  ({ type }: PlaygroundProps) => (
    <PlaygroundShell definition={definition} type={type} />
  );
