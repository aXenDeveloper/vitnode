import { BugIcon, FileTextIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./accordion";
import { Badge } from "./badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardIcon,
  type CardProps,
  CardTitle,
} from "./card";
import { CardDisclosure } from "./card-disclosure";
import { CopyButton } from "./copy-button";
import {
  type LibraryStackStep,
  type OwnStackStep,
  parseStackTrace,
  type StackStep,
  stackSteps,
} from "./parse-stack-trace";
import { moveRowFocus } from "./row-focus";
import { Textarea } from "./textarea";

/** A piece of a source file. */
export interface StackTraceCode {
  /** Number of the first line in `text`. */
  first: number;
  text: string;
}

interface StackTraceProps {
  className?: string;
  /**
   * Finds the code around a frame, so its row can open. Called while
   * rendering: return text you already have. Rows without code don't open.
   */
  code?: (
    step: Pick<OwnStackStep, "column" | "file" | "line">,
  ) => null | StackTraceCode | undefined;
  /** Tells the reader's own files apart. Skips packages and the runtime by default. */
  isOwn?: (file: string) => boolean;
  /** Text in the reader's language. */
  labels: {
    /** Copies the message and the reader's own steps. */
    copy: string;
    /** Names the complete, unmodified log. */
    fullLog: string;
    /** A folded run of library steps, such as "12 in react-dom". */
    library: (count: number, names: string) => string;
    /** Follows the file name, such as "line 48". */
    line: (line: number) => string;
    /** Names the list of steps. */
    steps: string;
    /** Such as "16 steps, 4 in your files". */
    summary: (steps: number, own: number) => string;
    /** Heading for a log that doesn't start with an error type. */
    title: string;
  };
  /** Original log text. Only pass data the current viewer may read. */
  value: string;
  /** Surface of the card. */
  variant?: CardProps["variant"];
}

const splitMessage = (message: string) => {
  const match = /^(?:Uncaught )?([A-Za-z_$][\w$.]*(?:Error|Exception)): /.exec(
    message,
  );

  return match
    ? { text: message.slice(match[0].length), type: match[1] }
    : { text: message, type: undefined };
};

const isOwnStep = (step: StackStep): step is OwnStackStep => "file" in step;

const stepKey = (step: StackStep) =>
  isOwnStep(step) ? step.sourceLine : (step.frames[0]?.sourceLine ?? 0);

const Rail = ({ tone }: { tone: "culprit" | "library" | "own" }) => (
  <span aria-hidden className="flex h-5 w-2 shrink-0 items-center">
    <span
      className={cn(
        "size-2 rounded-full",
        tone === "culprit"
          ? "bg-destructive"
          : tone === "own"
            ? "bg-foreground"
            : "border-muted-foreground/60 bg-background dark:bg-card border",
      )}
    />
  </span>
);

const ROW =
  "flex w-full min-w-0 items-start gap-3.5 px-2 py-2 pointer-coarse:py-3";

const Step = ({
  children,
  content,
  isLast,
  tone,
  value,
}: {
  children: React.ReactNode;
  content?: React.ReactNode;
  isLast: boolean;
  tone: React.ComponentProps<typeof Rail>["tone"];
  value: number;
}) => (
  <AccordionItem
    className={cn(
      "relative [--dot:--spacing(4.5)] not-last:border-b-0 pointer-coarse:[--dot:--spacing(5.5)]",
      !isLast &&
        "before:bg-border before:absolute before:start-2.75 before:top-(--dot) before:-bottom-(--dot) before:w-px",
    )}
    render={<li />}
    value={value}
  >
    {content ? (
      <>
        <AccordionTrigger
          className={cn(
            ROW,
            "justify-start font-normal **:data-[slot=accordion-trigger-icon]:my-0.5",
          )}
        >
          <Rail tone={tone} />
          {children}
        </AccordionTrigger>
        <AccordionContent className="ps-7.5 pt-1 pb-3">
          {content}
        </AccordionContent>
      </>
    ) : (
      <div className={cn(ROW, "relative")}>
        <Rail tone={tone} />
        {children}
      </div>
    )}
  </AccordionItem>
);

const Code = ({
  code,
  culprit,
  step,
}: {
  code: StackTraceCode;
  culprit: boolean;
  step: OwnStackStep;
}) => (
  <div
    className="bg-muted text-muted-foreground grid grid-cols-[auto_1fr] overflow-x-auto overscroll-x-contain rounded-lg py-2.5 font-mono text-xs leading-5"
    dir="ltr"
  >
    {code.text.split("\n").map((text, index) => {
      const line = code.first + index;
      const isHere = line === step.line;
      const start = step.column - 1;
      const word = isHere ? /^[\w$]+/.exec(text.slice(start))?.[0] : undefined;

      return (
        <div className={cn("contents", isHere && "text-foreground")} key={line}>
          <span className="bg-muted sticky start-0 px-3 text-end whitespace-nowrap tabular-nums select-none">
            {line}
          </span>
          <code className="pe-4 whitespace-pre">
            {word ? (
              <>
                {text.slice(0, start)}
                <mark
                  className={cn(
                    "-mx-0.5 rounded-sm px-0.5 py-0.5 text-inherit",
                    culprit ? "bg-destructive/25" : "bg-foreground/15",
                  )}
                >
                  {word}
                </mark>
                {text.slice(start + word.length)}
              </>
            ) : (
              text
            )}
          </code>
        </div>
      );
    })}
  </div>
);

const LibraryFrames = ({ frames }: Pick<LibraryStackStep, "frames">) => (
  <ol className="flex flex-col gap-1.5 font-mono text-xs" dir="ltr">
    {frames.map(({ location, name, sourceLine }) => {
      const file = location.replaceAll("\\", "/").split("/").at(-1);

      return (
        <li
          className="flex flex-wrap justify-between gap-x-4 wrap-anywhere"
          key={sourceLine}
          title={location}
        >
          {name ? <span>{name}</span> : null}
          <span>{file}</span>
        </li>
      );
    })}
  </ol>
);

const Steps = ({
  code: findCode,
  labels,
  steps,
}: Pick<StackTraceProps, "code" | "labels"> & { steps: StackStep[] }) => {
  const rows = steps.map(step => ({
    code: isOwnStep(step) ? (findCode?.(step) ?? null) : null,
    key: stepKey(step),
    step,
  }));
  const culprit = rows.find(({ step }) => isOwnStep(step));
  // Only library steps: the first group is all there is to read.
  const first = culprit ? (culprit.code ? culprit : undefined) : rows[0];

  return (
    <Accordion
      aria-label={labels.steps}
      className="max-h-160 overflow-y-auto overscroll-contain"
      defaultValue={first ? [first.key] : []}
      onKeyDown={moveRowFocus}
      render={<ol />}
    >
      {rows.map(({ code, key, step }, index) => {
        const isLast = index === rows.length - 1;
        if (!isOwnStep(step)) {
          return (
            <Step
              content={<LibraryFrames frames={step.frames} />}
              isLast={isLast}
              key={key}
              tone="library"
              value={key}
            >
              <span className="text-muted-foreground min-w-0 wrap-anywhere">
                {labels.library(step.frames.length, step.names.join(", "))}
              </span>
            </Step>
          );
        }

        const isCulprit = step === culprit?.step;

        return (
          <Step
            content={
              code ? (
                <Code code={code} culprit={isCulprit} step={step} />
              ) : undefined
            }
            isLast={isLast}
            key={key}
            tone={isCulprit ? "culprit" : "own"}
            value={key}
          >
            <span
              className="flex min-w-0 flex-1 flex-col gap-x-4 @md:flex-row @md:justify-between"
              title={step.location}
            >
              <span className="min-w-0 wrap-anywhere">
                <span className="font-mono font-medium" dir="ltr">
                  {step.path}
                </span>
                <span className="text-muted-foreground">
                  , {labels.line(step.line)}
                </span>
                {step.repeats > 1 ? (
                  <Badge className="ms-2" variant="secondary">
                    ×{step.repeats}
                  </Badge>
                ) : null}
              </span>
              {step.name ? (
                <span
                  className="text-muted-foreground min-w-0 font-mono text-xs leading-5 wrap-anywhere"
                  dir="ltr"
                >
                  {step.name}
                </span>
              ) : null}
            </span>
          </Step>
        );
      })}
    </Accordion>
  );
};

/** The message and the reader's own steps, short enough for a chat. */
const summaryOf = (
  message: string,
  steps: StackStep[],
  library: StackTraceProps["labels"]["library"],
) =>
  [
    message,
    ...steps.map(step =>
      isOwnStep(step)
        ? `    at ${step.name ? `${step.name} (${step.path}:${step.line}:${step.column})` : `${step.path}:${step.line}:${step.column}`}`
        : `    … ${library(step.frames.length, step.names.join(", "))}`,
    ),
  ].join("\n");

/**
 * An error log as a card: the message, then the calls that led to it, with the
 * reader's own files up front and libraries folded into one row. The complete
 * log stays one press away. Logs without JavaScript frames, or longer than 500
 * lines, show as plain text. Don't put it inside another Card.
 * @example
 * <StackTrace labels={labels} value={log} />
 */
export const StackTrace = ({
  className,
  code,
  isOwn,
  labels,
  value,
  variant = "secondary",
}: StackTraceProps) => {
  const t = useTranslations("core.global");
  const [copied, setCopied] = React.useState(false);
  const trace = React.useMemo(() => {
    const parsed = parseStackTrace(value);

    return parsed && { ...parsed, steps: stackSteps(parsed.frames, isOwn) };
  }, [isOwn, value]);
  const raw = (
    <Textarea
      aria-label={labels.fullLog}
      className="max-h-96 min-h-30 overscroll-contain font-mono"
      dir="ltr"
      readOnly
      value={value}
    />
  );

  if (!trace) {
    return (
      <Card className={className} data-slot="stack-trace" variant={variant}>
        <CardHeader>
          <CardIcon className="text-muted-foreground">
            <FileTextIcon aria-hidden weight="duotone" />
          </CardIcon>
          <CardTitle render={<h3 />}>{labels.title}</CardTitle>
          <CardAction>
            <CopyButton content={value} size="sm" />
          </CardAction>
        </CardHeader>
        <CardContent>{raw}</CardContent>
      </Card>
    );
  }

  const { text, type } = splitMessage(trace.message);
  const own = trace.steps.reduce(
    (count, step) => count + (isOwnStep(step) ? step.repeats : 0),
    0,
  );

  return (
    <Card className={className} data-slot="stack-trace" variant={variant}>
      <CardHeader>
        <CardIcon className="text-destructive">
          <BugIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle className="wrap-anywhere" render={<h3 />}>
          {type ?? labels.title}
        </CardTitle>
        <CardDescription>
          {labels.summary(trace.frames.length, own)}
        </CardDescription>
        <CardAction>
          <CopyButton
            content={summaryOf(trace.message, trace.steps, labels.library)}
            onCopiedChange={setCopied}
            size="sm"
          >
            {copied ? t("copied") : labels.copy}
          </CopyButton>
        </CardAction>
      </CardHeader>
      <CardContent className="@container flex flex-col gap-3">
        {text ? (
          <p className="max-h-60 overflow-y-auto overscroll-contain px-2 text-base leading-relaxed font-medium text-pretty wrap-anywhere whitespace-pre-wrap">
            {text}
          </p>
        ) : null}
        <Steps code={code} key={value} labels={labels} steps={trace.steps} />
      </CardContent>
      <CardDisclosure label={labels.fullLog}>
        <CardContent>{raw}</CardContent>
      </CardDisclosure>
    </Card>
  );
};
