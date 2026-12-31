import {
  ArrowRightIcon,
  ArrowsLeftRightIcon,
  CaretDownIcon,
  LockSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { AutoHeight } from "./auto-height";
import { Badge } from "./badge";
import { Button } from "./button";
import { Card, CardFooter, CardHeader, CardPanel } from "./card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";
import { Spinner } from "./spinner";
import { ValueSwap } from "./value-swap";
import { countWrittenWords, WrittenText } from "./written-text";

interface Language {
  label: string;
  locale: string;
}

/** One sentence and its translation. Both render as text. */
export interface TranslationPair {
  source: string;
  target: string;
}

/** Lets people pick both languages and swap them. */
export interface TranslatePanelLanguages {
  /** Called with both locales. Picking the other side's language swaps them. */
  onChange: (locales: { source: string; target: string }) => void;
  options: readonly Language[];
  sourceLabel: string;
  swapLabel: string;
  targetLabel: string;
}

/** Terms that always translate the same way. They are marked in both texts. */
export interface TranslatePanelGlossary {
  label: string;
  /** Follows a term that is the same in both languages: `Hilltop stays`. */
  staysLabel: string;
  terms: readonly TranslationPair[];
}

export interface TranslatePanelProps {
  /** A control beside the target language. */
  action?: React.ReactNode;
  /** Draws the panel as a card. Leave it off inside one. */
  card?: boolean;
  /** The translation, such as an editor. Use it instead of `pairs`. */
  children?: React.ReactNode;
  className?: string;
  defaultExpanded?: boolean;
  glossary?: TranslatePanelGlossary;
  hideSourceLabel?: string;
  languages?: TranslatePanelLanguages;
  /** Both texts, sentence by sentence. Pointing at one lights its pair. */
  pairs?: readonly TranslationPair[];
  /** With `hideSourceLabel`, lets people fold `source.content` to its preview. */
  showSourceLabel?: string;
  source: Language & { content?: React.ReactNode; preview?: string };
  /** Facts under the source, such as a word count. */
  sourceFooter?: React.ReactNode;
  status?: React.ReactNode;
  target: Language;
  /** Controls under the translation, such as the tone, Copy and Replace. */
  targetFooter?: React.ReactNode;
  /** Dims the old translation and shows a loader by its language. Leave it out when nothing translates here. */
  translating?: boolean;
}

const FOLD =
  "ease-fluid grid grid-rows-[1fr] transition-[grid-template-rows,opacity,visibility] duration-250 data-folded:invisible data-folded:grid-rows-[0fr] data-folded:opacity-0 data-folded:duration-180 motion-reduce:transition-none";

const LanguagePicker = ({
  align,
  label,
  onChange,
  options,
  value,
}: {
  align: "end" | "start";
  label: string;
  onChange: (locale: string) => void;
  options: readonly Language[];
  value: Language;
}) => (
  <Select
    onValueChange={next => {
      if (typeof next === "string") onChange(next);
    }}
    value={value.locale}
  >
    <SelectTrigger
      aria-label={label}
      className="hover:bg-foreground/5 border-transparent bg-transparent font-medium shadow-none dark:bg-transparent"
      size="sm"
    >
      <SelectValue>{value.label}</SelectValue>
    </SelectTrigger>
    <SelectContent align={align}>
      {options.map(option => (
        <SelectItem key={option.locale} value={option.locale}>
          {option.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

/** Each sentence with the number of words before it. */
const toSentences = (texts: readonly string[]) => {
  let total = 0;
  const sentences = texts.map(text => {
    const start = total;
    total += countWrittenWords(text);

    return { start, text };
  });

  return { sentences, total };
};

/** One side of the pairs. The sentence under the pointer lights up on both sides. */
const Sentences = ({
  active,
  locale,
  onActiveChange,
  terms,
  texts,
  write = false,
}: {
  active: null | number;
  locale: string;
  onActiveChange: (index: null | number) => void;
  terms: readonly string[];
  texts: readonly string[];
  write?: boolean;
}) => {
  const { sentences, total } = toSentences(texts);

  return (
    <p
      className="leading-7 text-pretty wrap-anywhere"
      dir="auto"
      lang={locale}
      onPointerLeave={() => onActiveChange(null)}
    >
      {sentences.map(({ start, text }, index) => (
        <React.Fragment key={`${start}-${text}`}>
          {index > 0 && " "}
          <span
            className="data-lit:bg-primary/12 dark:data-lit:bg-primary/25 rounded-sm box-decoration-clone py-1 transition-colors duration-150 motion-reduce:transition-none"
            data-lit={active === index || undefined}
            onPointerEnter={() => onActiveChange(index)}
          >
            <WrittenText
              start={start}
              terms={terms}
              text={text}
              total={total}
              write={write}
            />
          </span>
        </React.Fragment>
      ))}
    </p>
  );
};

/**
 * A text beside its translation. Pass `pairs` for text the panel shows itself,
 * or `source.content` and `children` for a rich source and a live editor. The
 * host owns translation and saving.
 *
 * @example
 * <TranslatePanel
 *   card
 *   pairs={[{ source: "Dzień dobry!", target: "Good morning!" }]}
 *   source={{ label: "Polish", locale: "pl" }}
 *   target={{ label: "English", locale: "en" }}
 * />
 */
export const TranslatePanel = ({
  action,
  card = false,
  children,
  className,
  defaultExpanded = true,
  glossary,
  hideSourceLabel,
  languages,
  pairs,
  showSourceLabel,
  source,
  sourceFooter,
  status,
  target,
  targetFooter,
  translating,
}: TranslatePanelProps) => {
  const id = React.useId();
  const foldable = !!hideSourceLabel && !!showSourceLabel;
  const [expanded, setExpanded] = React.useState(defaultExpanded || !foldable);
  const [active, setActive] = React.useState<null | number>(null);
  const [turns, setTurns] = React.useState(0);
  const translation = pairs?.map(pair => pair.target).join("\n");
  const [written, setWritten] = React.useState({ times: 0, translation });
  // The translation that was there on load is plain text. Each new one is written in.
  if (written.translation !== translation) {
    setWritten({ times: written.times + 1, translation });
  }

  const change = (next: { source: string; target: string }) => {
    if (next.source !== source.locale && next.target !== target.locale) {
      setTurns(turns + 1);
    }
    setActive(null);
    languages?.onChange(next);
  };
  const swap = () => change({ source: target.locale, target: source.locale });

  const pane = cn("flex min-w-0 flex-col gap-3 text-sm", card && "p-4");
  const footer = "mt-auto flex min-h-8 min-w-0 flex-wrap items-center gap-2";

  const header = (
    <>
      <div className="flex min-w-0 items-center">
        {languages ? (
          <LanguagePicker
            align="start"
            label={languages.sourceLabel}
            onChange={locale =>
              locale === target.locale
                ? swap()
                : change({ source: locale, target: target.locale })
            }
            options={languages.options}
            value={source}
          />
        ) : foldable ? (
          <button
            aria-controls={`${id}-source`}
            aria-expanded={expanded}
            aria-label={expanded ? hideSourceLabel : showSourceLabel}
            className="hover:bg-foreground/5 focus-visible:outline-ring flex min-h-8 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 pointer-coarse:min-h-11"
            onClick={() => setExpanded(!expanded)}
            type="button"
          >
            <span className="truncate">{source.label}</span>
            <CaretDownIcon
              aria-hidden
              className={cn(
                "text-muted-foreground ease-fluid size-3.5 shrink-0 transition-[rotate] duration-200 motion-reduce:transition-none",
                expanded && "rotate-180",
              )}
            />
          </button>
        ) : (
          <span className="truncate px-2 text-sm font-medium">
            {source.label}
          </span>
        )}
      </div>
      {languages ? (
        <Button
          aria-label={languages.swapLabel}
          className="rounded-full"
          onClick={swap}
          size="icon-sm"
          type="button"
          variant="outline"
        >
          <ArrowsLeftRightIcon
            aria-hidden
            className="ease-fluid transition-[rotate] duration-300 motion-reduce:transition-none"
            style={{ rotate: `${turns * 180}deg` }}
          />
        </Button>
      ) : (
        <ArrowRightIcon
          aria-hidden
          className="text-muted-foreground size-4 rtl:rotate-180"
        />
      )}
      <div
        className={cn(
          "flex min-w-0 flex-wrap-reverse items-center justify-end gap-x-2 gap-y-1",
          !languages && !action && "pe-2",
        )}
      >
        {translating !== undefined && (
          <span
            aria-hidden
            className={cn(
              "transition-opacity duration-150 motion-reduce:transition-none",
              !translating && "invisible opacity-0",
            )}
          >
            <Spinner aria-hidden className="text-primary size-3.5" />
          </span>
        )}
        {status && (
          <span className="text-muted-foreground min-w-0 text-xs" role="status">
            {status}
          </span>
        )}
        {languages ? (
          <LanguagePicker
            align="end"
            label={languages.targetLabel}
            onChange={locale =>
              locale === source.locale
                ? swap()
                : change({ source: source.locale, target: locale })
            }
            options={languages.options}
            value={target}
          />
        ) : (
          <span className="truncate text-sm font-medium">{target.label}</span>
        )}
        {action}
      </div>
    </>
  );

  const sourcePane = (
    <section
      aria-label={source.label}
      className={cn(
        "flex min-w-0 flex-col overflow-hidden transition-[opacity,visibility] duration-200 motion-reduce:transition-none",
        card
          ? "@xl/translate:border-e @xl/translate:data-folded:invisible @xl/translate:data-folded:border-transparent @xl/translate:data-folded:opacity-0"
          : "bg-muted/40 rounded-lg border @3xl/translate:data-folded:invisible @3xl/translate:data-folded:border-transparent @3xl/translate:data-folded:opacity-0",
      )}
      data-folded={!expanded || undefined}
      id={`${id}-source`}
    >
      {/* Side by side, the text keeps its width while the column closes over it. */}
      <div
        className={cn(
          pane,
          "flex-1",
          !card && !foldable && "p-3",
          foldable &&
            (card
              ? "@xl/translate:w-[50cqw]"
              : "@3xl/translate:w-[calc((100cqw-0.75rem)*0.4)]"),
        )}
      >
        {pairs ? (
          <Sentences
            active={active}
            locale={source.locale}
            onActiveChange={setActive}
            terms={glossary?.terms.map(term => term.source) ?? []}
            texts={pairs.map(pair => pair.source)}
          />
        ) : foldable ? (
          <div className="flex flex-col">
            <div
              className={FOLD}
              data-folded={expanded || undefined}
              inert={expanded}
            >
              <div className="min-h-0 overflow-hidden">
                <p
                  className={cn(
                    "text-muted-foreground truncate",
                    !card && "px-3 py-2",
                  )}
                  dir="auto"
                  lang={source.locale}
                >
                  {source.preview}
                </p>
              </div>
            </div>
            <div
              className={FOLD}
              data-folded={!expanded || undefined}
              inert={!expanded}
            >
              <div className="min-h-0 overflow-hidden">
                <div
                  className={cn(
                    "focus-visible:outline-ring max-h-96 overflow-auto rounded-lg leading-relaxed wrap-anywhere focus-visible:outline-2 focus-visible:-outline-offset-2 @3xl/translate:max-h-[65dvh]",
                    !card && "p-3",
                  )}
                  dir="auto"
                  lang={source.locale}
                  // A long source scrolls, so the keyboard has to reach it.
                  role="group"
                  tabIndex={0}
                >
                  {source.content}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="leading-relaxed" dir="auto" lang={source.locale}>
            {source.content}
          </div>
        )}
        {sourceFooter && (
          <div className={cn(footer, "text-muted-foreground text-xs")}>
            {sourceFooter}
          </div>
        )}
      </div>
    </section>
  );

  const targetPane = (
    <section
      aria-busy={translating}
      aria-label={target.label}
      className={cn(
        pane,
        !card && pairs && "bg-muted/40 rounded-lg border p-3",
      )}
    >
      <div
        aria-live={pairs ? "polite" : undefined}
        className={cn(
          "min-w-0 transition-opacity duration-150 motion-reduce:transition-none",
          translating && "opacity-50",
        )}
        lang={target.locale}
      >
        {pairs ? (
          <AutoHeight>
            <Sentences
              active={active}
              key={written.times}
              locale={target.locale}
              onActiveChange={setActive}
              terms={glossary?.terms.map(term => term.target) ?? []}
              texts={pairs.map(pair => pair.target)}
              write={written.times > 0}
            />
          </AutoHeight>
        ) : (
          children
        )}
      </div>
      {targetFooter && <div className={footer}>{targetFooter}</div>}
    </section>
  );

  const terms = glossary && glossary.terms.length > 0 && (
    <>
      <span>{glossary.label}</span>
      <ul className="flex min-w-0 flex-wrap gap-1.5">
        {glossary.terms.map(term => {
          const stays = term.source === term.target;

          return (
            // Swapping the languages turns each term around in its place.
            <li
              className="min-w-0"
              key={[term.source, term.target].sort().join("\n")}
            >
              <Badge size="md" variant="outline">
                <LockSimpleIcon aria-hidden weight="duotone" />
                <ValueSwap swapKey={`${term.source}\n${term.target}`}>
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="text-foreground truncate">
                      {term.source}
                    </span>
                    {stays ? (
                      <span>{glossary.staysLabel}</span>
                    ) : (
                      <>
                        <ArrowRightIcon
                          aria-hidden
                          className="size-3 shrink-0 rtl:rotate-180"
                        />
                        <span className="text-foreground truncate">
                          {term.target}
                        </span>
                      </>
                    )}
                  </span>
                </ValueSwap>
              </Badge>
            </li>
          );
        })}
      </ul>
    </>
  );

  if (!card) {
    return (
      <div
        className={cn("@container/translate flex flex-col gap-3", className)}
        data-slot="translate-panel"
      >
        <div className="grid min-h-10 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-lg border p-1">
          {header}
        </div>
        <div
          className={cn(
            "ease-fluid grid min-w-0 grid-cols-1 gap-3 transition-[grid-template-columns,column-gap] duration-250 motion-reduce:transition-none",
            pairs
              ? "@xl/translate:grid-cols-2"
              : expanded
                ? "items-start @3xl/translate:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                : "items-start @3xl/translate:grid-cols-[minmax(0,0fr)_minmax(0,3fr)] @3xl/translate:gap-x-0",
          )}
        >
          {sourcePane}
          {targetPane}
        </div>
        {terms && (
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
            {terms}
          </div>
        )}
      </div>
    );
  }

  return (
    <Card
      className={cn("@container/translate", className)}
      data-slot="translate-panel"
      variant="secondary"
    >
      <CardHeader className="grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] px-1.5 py-1">
        {header}
      </CardHeader>
      <CardPanel>
        <div
          className={cn(
            "divide-border ease-fluid grid flex-1 grid-cols-1 divide-y transition-[grid-template-columns] duration-250 motion-reduce:transition-none @xl/translate:divide-y-0",
            expanded
              ? "@xl/translate:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
              : "@xl/translate:grid-cols-[minmax(0,0fr)_minmax(0,1fr)]",
          )}
        >
          {sourcePane}
          {targetPane}
        </div>
      </CardPanel>
      {terms && <CardFooter className="px-4">{terms}</CardFooter>}
    </Card>
  );
};
