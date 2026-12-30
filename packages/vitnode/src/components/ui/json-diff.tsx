import { FileTextIcon, GitDiffIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./accordion";
import { Button } from "./button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardPanel,
  type CardProps,
  CardTitle,
} from "./card";
import { CardDisclosure } from "./card-disclosure";
import { CopyButton } from "./copy-button";
import { EmptyMessage } from "./empty";
import {
  diffJson,
  inlineJson,
  type JsonChange,
  type JsonDiffType,
  type JsonDiffValue,
  jsonExcerpt,
  type JsonLine,
  jsonTypes,
} from "./json-diff-utils";
import { RevealRow } from "./reveal-row";
import { moveRowFocus } from "./row-focus";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";
import { ValueSwap } from "./value-swap";

export type { JsonDiffType, JsonDiffValue };

/** Text for {@link JsonDiff}. Labels after a path read as the rest of a sentence. */
export interface JsonDiffLabels {
  /** After the path of a new key, such as "is new." */
  added: string;
  /** Names the new snapshot. */
  after: string;
  /** Names the original snapshot. */
  before: string;
  /** After the path of a short value, such as "was 10 and is 25 now." */
  changed: (before: string, after: string) => string;
  /** Copies the sentences shown. Leave it out to hide the button. */
  copy?: (count: number) => string;
  /** After the path of a longer value, such as "has a new value." */
  edited: string;
  /** Shown when both snapshots match. */
  empty: string;
  /** Stands where the other snapshot has a key. */
  missing: string;
  /** Neighbours or changes left out, such as "… 4 more". */
  more: (count: number) => string;
  /** After the path of a key that is gone. */
  removed: string;
  /** After a path whose type changed, such as "was a number and is a text now." */
  retyped: (before: JsonDiffType, after: JsonDiffType) => string;
  /** Heading above the changes. Gets 0 when both snapshots match. */
  title: (count: number) => string;
}

/** Text for the view that puts breaking changes first. */
export interface JsonDiffBreakingLabels {
  /** One line under the heading. */
  description: string;
  /** After the path of a value that is empty now. */
  emptied: string;
  /** Before the path that holds the old value now. */
  moved: string;
  /** Button that opens the harmless changes. */
  others: (count: number) => string;
  /** Between the old and the new name of a key, such as "looks renamed to". */
  renamed: string;
  /** Heading above the breaking changes. */
  title: (count: number) => string;
}

interface JsonDiffProps {
  /** New snapshot. */
  after: JsonDiffValue;
  /** Original snapshot. */
  before: JsonDiffValue;
  /**
   * Put changes that may break a reader of the old value first: keys that are
   * gone, renamed, empty or of another type. The rest folds into the footer.
   */
  breaking?: JsonDiffBreakingLabels;
  className?: string;
  labels: JsonDiffLabels;
  /** Surface of the card. */
  variant?: CardProps["variant"];
}

const PAGE = 100;

const predicate = (
  change: JsonChange,
  labels: JsonDiffLabels,
  breaking: JsonDiffBreakingLabels | undefined,
) => {
  if (change.kind === "added") return labels.added;
  if (change.kind === "removed") return labels.removed;
  if (change.kind === "emptied") return breaking?.emptied ?? labels.edited;
  if (change.kind === "renamed") return breaking?.renamed ?? labels.removed;
  if (change.kind === "retyped") {
    const types = jsonTypes(change);

    return labels.retyped(types.before, types.after);
  }
  const before = inlineJson(change.before);
  const after = inlineJson(change.after);

  return before === null || after === null
    ? labels.edited
    : labels.changed(before, after);
};

const Path = ({ children }: { children: string }) => (
  <code className="font-mono font-medium wrap-anywhere" dir="ltr">
    {children}
  </code>
);

const LINE =
  "block ps-[calc(var(--depth)*2ch)] whitespace-pre-wrap wrap-anywhere";

const Line = ({ labels, line }: { labels: JsonDiffLabels; line: JsonLine }) => (
  <span
    className={cn(
      LINE,
      (line.tone === "missing" || line.tone === "more") && "font-sans",
    )}
    style={{ "--depth": line.depth } as React.CSSProperties}
  >
    {line.tone === "missing"
      ? labels.missing
      : line.tone === "more"
        ? labels.more(line.hidden ?? 0)
        : line.text}
  </span>
);

const Excerpt = ({
  className,
  label,
  labels,
  lines,
  tone,
}: {
  className?: string;
  label: string;
  labels: JsonDiffLabels;
  lines: JsonLine[];
  tone: "destructive" | "success";
}) => {
  const isMarked = ({ tone: line }: JsonLine) =>
    line === "target" || line === "missing";
  const start = lines.findIndex(isMarked);
  const end = lines.findLastIndex(isMarked) + 1;
  const toLine = (line: JsonLine) => (
    <Line key={line.id} labels={labels} line={line} />
  );

  return (
    <div
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
      data-side={label}
    >
      <span className="text-muted-foreground hidden text-xs font-medium @lg:block">
        {label}
      </span>
      <code
        aria-label={label}
        className="bg-muted text-muted-foreground block max-h-96 flex-1 overflow-y-auto overscroll-contain rounded-lg p-2 font-mono text-xs leading-5"
        dir="ltr"
        role="group"
      >
        <span className="block px-2">{lines.slice(0, start).map(toLine)}</span>
        <span
          className={cn(
            "text-foreground block rounded-md px-2",
            tone === "destructive" ? "bg-destructive-soft" : "bg-success-soft",
          )}
        >
          {lines.slice(start, end).map(toLine)}
        </span>
        <span className="block px-2">{lines.slice(end).map(toLine)}</span>
      </code>
    </div>
  );
};

/** Both snapshots around one change. Narrow cards show one side at a time. */
const Sides = ({
  after,
  before,
  change,
  labels,
}: Pick<JsonDiffProps, "after" | "before" | "labels"> & {
  change: JsonChange;
}) => {
  const [side, setSide] = React.useState<"after" | "before">("after");
  const oldPlace = { keys: change.keys, root: before };
  const newPlace = {
    keys: change.kind === "renamed" && change.to ? change.to.keys : change.keys,
    root: after,
  };
  // Both sides share one cell, so switching never changes the height.
  const sideClass = (own: typeof side) =>
    cn(
      "ease-fluid transition-[opacity,visibility] duration-200 motion-reduce:duration-100 @max-lg:col-start-1 @max-lg:row-start-1",
      side !== own && "@max-lg:invisible @max-lg:opacity-0",
    );

  return (
    <div className="flex flex-col gap-2">
      <ToggleGroup
        aria-label={`${labels.before} / ${labels.after}`}
        className="flex w-full *:flex-1 @lg:hidden"
        onValueChange={([next]) => {
          if (next === "after" || next === "before") setSide(next);
        }}
        size="sm"
        value={[side]}
      >
        <ToggleGroupItem value="before">{labels.before}</ToggleGroupItem>
        <ToggleGroupItem value="after">{labels.after}</ToggleGroupItem>
      </ToggleGroup>
      <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
        <Excerpt
          className={sideClass("before")}
          label={labels.before}
          labels={labels}
          lines={jsonExcerpt(before, oldPlace.keys, newPlace)}
          tone="destructive"
        />
        <Excerpt
          className={sideClass("after")}
          label={labels.after}
          labels={labels}
          lines={jsonExcerpt(after, newPlace.keys, oldPlace)}
          tone={change.breaks ? "destructive" : "success"}
        />
      </div>
    </div>
  );
};

const dotTone = ({ breaks, kind }: JsonChange) =>
  breaks || kind === "removed"
    ? "bg-destructive"
    : kind === "added"
      ? "bg-success"
      : "bg-muted-foreground/60";

const Changes = ({
  after,
  before,
  breaking,
  changes,
  empty,
  label,
  labels,
  openFirst = false,
}: Omit<JsonDiffProps, "className" | "variant"> & {
  changes: JsonChange[];
  /** Takes the place of the list when no change is left. */
  empty?: React.ReactNode;
  label: string;
  openFirst?: boolean;
}) => {
  const [limit, setLimit] = React.useState(PAGE);
  const [first] = changes;

  return (
    <CardPanel>
      <MotionFeatures>
        <Accordion
          aria-label={label}
          defaultValue={openFirst && first ? [first.path] : []}
          onKeyDown={moveRowFocus}
          render={<ul />}
        >
          <AnimatePresence initial={false}>
            {changes.slice(0, limit).map(change => (
              <RevealRow className="not-last:border-b" key={change.path}>
                <AccordionItem value={change.path}>
                  <AccordionTrigger className="items-start rounded-none px-(--card-spacing) font-normal **:data-[slot=accordion-trigger-icon]:my-0.5">
                    <span
                      aria-hidden
                      className="flex h-5 w-2 shrink-0 items-center"
                    >
                      <span
                        className={cn(
                          "ease-fluid size-2 rounded-full transition-[background-color] duration-200",
                          dotTone(change),
                        )}
                      />
                    </span>
                    <span className="min-w-0 text-pretty wrap-anywhere">
                      <Path>{change.path}</Path>{" "}
                      {predicate(change, labels, breaking)}
                      {change.kind === "renamed" && change.to ? (
                        <>
                          {" "}
                          <Path>{change.to.path}</Path>
                        </>
                      ) : null}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="@container flex flex-col gap-2 px-(--card-spacing) pb-4 @sm:ps-[calc(var(--card-spacing)+--spacing(5))]">
                    <Sides
                      after={after}
                      before={before}
                      change={change}
                      labels={labels}
                    />
                    {breaking && change.to && change.kind !== "renamed" ? (
                      <p className="text-xs leading-relaxed">
                        {breaking.moved}{" "}
                        <span className="text-foreground">
                          <Path>{change.to.path}</Path>
                        </span>
                      </p>
                    ) : null}
                  </AccordionContent>
                </AccordionItem>
              </RevealRow>
            ))}
            {changes.length === 0 && empty ? (
              <RevealRow key="empty">{empty}</RevealRow>
            ) : null}
          </AnimatePresence>
        </Accordion>
      </MotionFeatures>
      {changes.length > limit ? (
        <Button
          className="rounded-none"
          onClick={() => setLimit(limit + PAGE)}
          type="button"
          variant="ghost"
        >
          {labels.more(changes.length - limit)}
        </Button>
      ) : null}
    </CardPanel>
  );
};

/**
 * What changed between two JSON snapshots, one sentence per path. Open a
 * sentence to see the place in both. Compares object keys independently of
 * order and arrays by index. Renders its own Card, so don't put it inside
 * another. Pass only data the reader may see in both snapshots.
 * @example
 * <JsonDiff before={{ limit: 5 }} after={{ limit: 10 }} labels={labels} />
 */
export const JsonDiff = ({
  after,
  before,
  breaking,
  className,
  labels,
  variant = "secondary",
}: JsonDiffProps) => {
  const t = useTranslations("core.global");
  const [copied, setCopied] = React.useState(false);
  const [showsOthers, setShowsOthers] = React.useState(false);
  const isBreaking = breaking !== undefined;
  const changes = React.useMemo(
    () => diffJson(before, after, isBreaking),
    [after, before, isBreaking],
  );
  const risky = changes.filter(change => change.breaks);
  const others = changes.filter(change => !change.breaks);
  // Nothing breaks: list what changed right away instead of folding it.
  const isSplit = breaking !== undefined && risky.length > 0;
  const main = isSplit ? risky : changes;
  const copyable = isSplit && !showsOthers ? risky : changes;
  const title = isSplit
    ? breaking.title(risky.length)
    : labels.title(changes.length);
  const shared = { after, before, breaking, labels };
  const copy =
    labels.copy && changes.length ? (
      <CopyButton
        className="ms-auto"
        content={copyable
          .map(
            change =>
              `- \`${change.path}\` ${predicate(change, labels, breaking)}${
                change.kind === "renamed" && change.to
                  ? ` \`${change.to.path}\``
                  : ""
              }`,
          )
          .join("\n")}
        onCopiedChange={setCopied}
        size="sm"
      >
        {copied ? t("copied") : labels.copy(copyable.length)}
      </CopyButton>
    ) : null;

  return (
    <Card className={className} data-slot="json-diff" variant={variant}>
      <CardHeader>
        <CardIcon>
          <GitDiffIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle>
          <ValueSwap swapKey={title}>{title}</ValueSwap>
        </CardTitle>
        {isSplit ? (
          <CardDescription>{breaking.description}</CardDescription>
        ) : null}
      </CardHeader>
      <Changes
        {...shared}
        changes={main}
        empty={
          <EmptyMessage
            icon={<FileTextIcon aria-hidden weight="duotone" />}
            illustration="document"
          >
            {labels.empty}
          </EmptyMessage>
        }
        key={isSplit ? "breaking" : "all"}
        label={title}
        openFirst={isSplit}
      />
      {isSplit && others.length ? (
        <CardDisclosure
          action={copy}
          label={breaking.others(others.length)}
          onOpenChange={setShowsOthers}
        >
          <Changes
            {...shared}
            changes={others}
            label={breaking.others(others.length)}
          />
        </CardDisclosure>
      ) : copy ? (
        <CardFooter>{copy}</CardFooter>
      ) : null}
    </Card>
  );
};
