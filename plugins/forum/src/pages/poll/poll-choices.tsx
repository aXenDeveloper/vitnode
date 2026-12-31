import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from "@dnd-kit/modifiers";
import {
  arrayMove,
  defaultAnimateLayoutChanges,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CircleIcon,
  DotsSixVerticalIcon,
  PlusIcon,
  SquareIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { MotionFeatures } from "@vitnode/core/components/motion-features";
import { Button } from "@vitnode/core/components/ui/button";
import { cn } from "cn";
import { AnimatePresence, useIsPresent, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { FORUM_POLL_LIMITS } from "@/polls/contract";

import { FoldReveal } from "../fold-reveal";
import {
  newOptionKey,
  type PollDraft,
  type PollDraftErrors,
} from "./poll-draft";
import { FieldProblem } from "./poll-field-problem";

type Choices = PollDraft["options"];
const { optionsMin, optionMax } = FORUM_POLL_LIMITS;

// Out of the way until the row is in use; always there for touch.
const rowActionClassName =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring grid size-8 shrink-0 place-items-center rounded-md outline-none transition-[color,opacity] duration-150 focus-visible:ring-2 pointer-coarse:h-11 pointer-coarse:w-9 pointer-fine:opacity-0 pointer-fine:group-focus-within/choice:opacity-100 pointer-fine:group-hover/choice:opacity-100 pointer-fine:aria-expanded:opacity-100";

const ChoiceRow = ({
  option,
  index,
  count,
  error,
  move,
  remove,
  change,
  advance,
  inputRef,
  marker,
}: {
  advance: () => void;
  change: (label: string) => void;
  count: number;
  error?: string;
  index: number;
  inputRef: React.Ref<HTMLInputElement>;
  /** What a voter sees before the choice: a circle, a box or its place. */
  marker: React.ReactNode;
  move: (to: number) => void;
  option: Choices[number];
  remove: () => void;
}) => {
  const t = useTranslations("@vitnode/forum.polls.editor.options");
  const id = React.useId();
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const [expanded, toggle] = React.useState(false);
  const handle = React.useRef<HTMLButtonElement>(null);
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    isDragging,
    transform,
    transition,
  } = useSortable({
    id: option.key,
    disabled: !present,
    transition: reduced
      ? null
      : { duration: 210, easing: "cubic-bezier(0.22,0.75,0.22,1)" },
    // A move made with the buttons should settle just like a drop.
    animateLayoutChanges: args =>
      defaultAnimateLayoutChanges({
        ...args,
        wasDragging:
          args.wasDragging || args.items.length === args.previousItems.length,
      }),
  });
  const label = option.label.trim() || t("item", { index: index + 1 });
  const close = () => {
    toggle(false);
    handle.current?.focus({ preventScroll: true });
  };
  const step = (by: number) => {
    if (index + by < 0 || index + by >= count) return;
    close();
    move(index + by);
  };
  return (
    <li
      className={cn("relative min-w-0", isDragging && "z-10")}
      inert={!present}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <m.div
        // One short row opens and closes its own space; a transform would
        // overlap the choices below.
        // react-doctor-disable-next-line react-doctor/no-layout-property-animation
        animate={{ height: "auto", opacity: 1 }}
        className="overflow-clip"
        exit={
          reduced
            ? { opacity: 0 }
            : {
                height: 0,
                opacity: 0,
                transition: { duration: 0.15, ease: "easeInOut" },
              }
        }
        initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      >
        <div className="p-1">
          <div
            className={cn(
              "bg-card text-card-foreground border-input focus-within:border-ring focus-within:ring-ring/25 group/choice flex min-w-0 items-center gap-2.5 rounded-lg border ps-3 pe-1 transition-[scale] duration-150 ease-out focus-within:ring-2 motion-reduce:transition-none",
              error && "border-destructive",
              isDragging
                ? "border-primary shadow-md motion-safe:scale-[1.008]"
                : "dark:bg-input/30",
            )}
          >
            <span
              aria-hidden
              className="text-muted-foreground grid size-5 shrink-0 place-items-center text-sm font-medium tabular-nums [&_svg]:size-5"
            >
              {marker}
            </span>
            <input
              aria-describedby={error ? `${id}-error` : undefined}
              aria-invalid={!!error}
              aria-label={t("item", { index: index + 1 })}
              autoComplete="off"
              className="placeholder:text-muted-foreground h-11 min-w-0 flex-1 scroll-mt-24 scroll-mb-28 truncate bg-transparent text-base outline-none pointer-fine:text-sm"
              enterKeyHint="next"
              maxLength={optionMax}
              onChange={event => change(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  advance();
                }
                if (
                  event.key === "Backspace" &&
                  option.label === "" &&
                  count > optionsMin
                ) {
                  event.preventDefault();
                  remove();
                }
              }}
              placeholder={t("placeholder", { index: index + 1 })}
              ref={inputRef}
              value={option.label}
            />
            <button
              {...attributes}
              {...listeners}
              aria-controls={`${id}-moves`}
              aria-expanded={expanded}
              aria-label={t("move", { label })}
              className={cn(
                rowActionClassName,
                "cursor-grab touch-none select-none active:cursor-grabbing",
              )}
              onClick={() => toggle(!expanded)}
              onKeyDown={event => {
                if (
                  event.altKey &&
                  (event.key === "ArrowUp" || event.key === "ArrowDown")
                ) {
                  event.preventDefault();
                  step(event.key === "ArrowUp" ? -1 : 1);
                  return;
                }
                if (expanded && event.key === "Escape") {
                  close();
                  return;
                }
                listeners?.onKeyDown?.(event);
              }}
              ref={node => {
                handle.current = node;
                setActivatorNodeRef(node);
              }}
              title={t("hint")}
              type="button"
            >
              <DotsSixVerticalIcon
                aria-hidden
                className="size-4.5 [&_path[opacity]]:hidden"
              />
            </button>
            {count > optionsMin ? (
              <button
                aria-label={t("remove", { label })}
                className={cn(rowActionClassName, "cursor-pointer")}
                onClick={remove}
                type="button"
              >
                <XIcon aria-hidden className="size-4" />
              </button>
            ) : null}
          </div>
          <FoldReveal open={expanded}>
            <div
              aria-hidden={!expanded}
              className="flex flex-wrap items-center justify-end gap-1 pt-1 pointer-coarse:*:min-h-11"
              id={`${id}-moves`}
            >
              <Button
                aria-label={t("up", { label })}
                disabled={index === 0}
                onClick={() => step(-1)}
                size="sm"
                type="button"
                variant="outline"
              >
                <ArrowUpIcon aria-hidden />
                {t("up_short")}
              </Button>
              <Button
                aria-label={t("down", { label })}
                disabled={index === count - 1}
                onClick={() => step(1)}
                size="sm"
                type="button"
                variant="outline"
              >
                <ArrowDownIcon aria-hidden />
                {t("down_short")}
              </Button>
              <Button onClick={close} size="sm" type="button" variant="ghost">
                {t("done")}
              </Button>
            </div>
          </FoldReveal>
          <FieldProblem id={`${id}-error`} message={error} />
        </div>
      </m.div>
    </li>
  );
};

/** Keep choice identity, text and focus together across drops, button moves and edits. */
export const PollChoices = ({
  optionsMax = FORUM_POLL_LIMITS.optionsMax,
  options,
  errors,
  onChange,
  end,
  marker,
}: {
  /** Shown at the end of the "Add choice" line. */
  end?: React.ReactNode;
  errors: PollDraftErrors;
  marker: "multiple" | "ranked" | "single";
  onChange: (options: Choices) => void;
  options: Choices;
  optionsMax?: number;
}) => {
  const t = useTranslations("@vitnode/forum.polls.editor.options");
  const id = React.useId();
  const inputs = React.useRef(new Map<string, HTMLInputElement>());
  const focusKey = React.useRef<null | string>(null);
  const [announcement, announce] = React.useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  React.useLayoutEffect(() => {
    if (focusKey.current !== null) {
      inputs.current.get(focusKey.current)?.focus();
      focusKey.current = null;
    }
  }, [options]);
  const add = () => {
    if (options.length >= optionsMax) return;
    const key = newOptionKey();
    focusKey.current = key;
    onChange([...options, { key, label: "" }]);
  };
  const remove = (index: number) => {
    if (options.length <= optionsMin) return;
    const next = options.filter((_, at) => at !== index);
    focusKey.current = next[Math.max(0, index - 1)]?.key ?? null;
    onChange(next);
  };
  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || from === to) return;
    const choice = options[from];
    if (!choice) return;
    onChange(arrayMove(options, from, to));
    announce(
      t("moved", {
        label: choice.label.trim() || t("item", { index: from + 1 }),
        position: to + 1,
        count: options.length,
      }),
    );
  };
  const position = (key: number | string) =>
    options.findIndex(option => option.key === key);
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="sr-only">{t("label")}</legend>
      <MotionFeatures>
        <DndContext
          accessibility={{
            screenReaderInstructions: { draggable: t("instructions") },
            announcements: {
              onDragStart: ({ active }) =>
                t("picked", { index: position(active.id) + 1 }),
              onDragOver: ({ over }) =>
                over
                  ? t("position", {
                      position: position(over.id) + 1,
                      count: options.length,
                    })
                  : undefined,
              onDragCancel: () => t("cancelled"),
              onDragEnd: ({ active, over }) =>
                !over || active.id === over.id ? t("unchanged") : undefined,
            },
          }}
          collisionDetection={closestCenter}
          id={id}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={({ active, over }) => {
            if (over) move(position(active.id), position(over.id));
          }}
          sensors={sensors}
        >
          <SortableContext
            items={options.map(o => o.key)}
            strategy={verticalListSortingStrategy}
          >
            <ol className="isolate -mx-1">
              <AnimatePresence initial={false}>
                {options.map((option, index) => (
                  <ChoiceRow
                    advance={() => {
                      const next = options[index + 1];
                      if (next) inputs.current.get(next.key)?.focus();
                      else add();
                    }}
                    change={label =>
                      onChange(
                        options.map(o =>
                          o.key === option.key ? { ...o, label } : o,
                        ),
                      )
                    }
                    count={options.length}
                    error={errors[`options.${String(index)}`]}
                    index={index}
                    inputRef={node => {
                      if (node) inputs.current.set(option.key, node);
                      else inputs.current.delete(option.key);
                    }}
                    key={option.key}
                    marker={
                      marker === "ranked" ? (
                        index + 1
                      ) : marker === "multiple" ? (
                        <SquareIcon />
                      ) : (
                        <CircleIcon />
                      )
                    }
                    move={to => move(index, to)}
                    option={option}
                    remove={() => remove(index)}
                  />
                ))}
              </AnimatePresence>
            </ol>
          </SortableContext>
        </DndContext>
      </MotionFeatures>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <button
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring disabled:hover:text-muted-foreground flex h-11 cursor-pointer items-center gap-2.5 rounded-lg ps-3.25 pe-3 text-sm transition-colors duration-150 outline-none focus-visible:ring-2 disabled:cursor-default pointer-coarse:text-base"
          disabled={options.length >= optionsMax}
          onClick={add}
          type="button"
        >
          <PlusIcon aria-hidden className="size-5 p-0.5" />
          {options.length >= optionsMax
            ? t("full", { max: optionsMax })
            : t("add")}
        </button>
        {end}
      </div>
      <span className="sr-only" role="status">
        {announcement}
      </span>
      <FieldProblem id={`${id}-error`} message={errors.options} />
    </fieldset>
  );
};
