import { ArrowUpRightIcon } from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { MotionFeatures } from "@vitnode/core/components/motion-features";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { manifest } from "@/manifest.gen";

import type { Forum } from "./forum-data";

import { ForumIcon } from "./forum-ui";

const MIN_TITLE = 3;
const DEBOUNCE_MS = 300;
const EASE_OUT = [0.32, 0.72, 0, 1] as const;

const useDebounced = <T,>(value: T, ms: number) => {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, ms);

    return () => {
      clearTimeout(timer);
    };
  }, [value, ms]);

  return debounced;
};

/**
 * Public topics that share words with the title being written, from the
 * forum's `/topics/similar` route. Empty while the title is too short.
 */
export const useSimilarTopics = (title: string) => {
  const trimmed = title.trim();
  const term = useDebounced(trimmed, DEBOUNCE_MS);
  const enabled = term.length >= MIN_TITLE;
  const query = useQuery({
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/topics/similar",
        args: { query: { title: term } },
        options: { signal },
      });
      if (res.status !== 200) {
        throw new Error(`Similar topics answered ${res.status}.`);
      }

      return await res.json();
    },
    queryKey: [manifest.id, "similar-topics", term],
    retry: false,
    staleTime: 60_000,
  });
  // A title cleared since the last search shows nothing, not the old answer.
  if (!enabled || trimmed.length < MIN_TITLE) {
    return { items: [], searched: false };
  }

  return { items: query.data?.items ?? [], searched: query.data !== undefined };
};

/** The title with the searched words in bold. */
const Highlight = ({ terms, text }: { terms: string[]; text: string }) => {
  if (terms.length === 0) return <>{text}</>;
  const pattern = new RegExp(
    `(${terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("|")})`,
    "giu",
  );
  // Keyed by where each part starts, which no two parts share.
  const parts: { bold: boolean; part: string; start: number }[] = [];
  let start = 0;
  // The same Unicode form as the terms, so an accented word still matches.
  for (const [index, part] of text.normalize("NFC").split(pattern).entries()) {
    // Split leaves an empty string before a match at the very start.
    if (part === "") continue;
    parts.push({ bold: index % 2 === 1, part, start });
    start += part.length;
  }

  return (
    <>
      {parts.map(({ bold, part, start }) =>
        bold ? (
          <strong className="text-foreground font-semibold" key={start}>
            {part}
          </strong>
        ) : (
          <React.Fragment key={start}>{part}</React.Fragment>
        ),
      )}
    </>
  );
};

/**
 * Wraps the title field: while it has focus, a panel under it lists topics
 * that may already cover the same thing. Escape closes the panel until the
 * title changes; it never shows when there is nothing to list. Each topic
 * opens in a new tab, so the draft stays.
 */
export const TopicSimilarDropdown = ({
  children,
  forums,
  title,
}: {
  children: React.ReactNode;
  forums: Forum[];
  title: string;
}) => {
  const t = useTranslations("@vitnode/forum.topics.new.similar");
  const { items } = useSimilarTopics(title);
  const reduceMotion = useReducedMotion() ?? false;
  const [focused, setFocused] = React.useState(false);
  const [dismissedFor, setDismissedFor] = React.useState<null | string>(null);
  const open = focused && dismissedFor !== title && items.length > 0;
  const forumById = new Map(forums.map(forum => [forum.id, forum]));

  return (
    <div
      className="relative"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
        }
      }}
      onFocus={() => {
        setFocused(true);
      }}
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setDismissedFor(title);
        }
      }}
    >
      {children}
      <MotionFeatures>
        <AnimatePresence>
          {open ? (
            <m.section
              animate={{ opacity: 1, scale: 1, y: 0 }}
              aria-label={t("label")}
              className="bg-popover text-popover-foreground ring-foreground/10 absolute inset-x-0 top-20 z-20 flex origin-top flex-col gap-0.5 rounded-lg p-1.5 shadow-lg ring-1"
              exit={{
                opacity: 0,
                scale: reduceMotion ? 1 : 0.98,
                transition: { duration: 0.12, ease: EASE_OUT },
              }}
              initial={{
                opacity: 0,
                scale: reduceMotion ? 1 : 0.97,
                y: reduceMotion ? 0 : -4,
              }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
            >
              <h3 className="text-muted-foreground flex items-center justify-between gap-2 px-2.5 pt-1 pb-1.5 text-xs font-normal">
                <span>{t("title")}</span>
                <span className="hidden pointer-fine:inline">
                  {t("close_hint")}
                </span>
              </h3>
              <ul className="flex flex-col gap-0.5">
                {items.map((item, index) => {
                  const forum =
                    item.forumId === null
                      ? undefined
                      : forumById.get(item.forumId);

                  return (
                    <m.li
                      animate={{ opacity: 1, y: 0 }}
                      initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                      key={item.id}
                      transition={{
                        delay: 0.04 + index * 0.03,
                        duration: 0.22,
                        ease: EASE_OUT,
                      }}
                    >
                      <HrefLink
                        className="hover:bg-muted/60 focus-visible:ring-ring/50 group flex min-h-12 items-start gap-3 rounded-md px-2.5 py-2 transition-colors duration-150 ease-out outline-none focus-visible:ring-3"
                        href={item.url}
                        rel="noopener"
                        target="_blank"
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-muted-foreground line-clamp-2 text-sm leading-relaxed underline-offset-4 group-hover:underline">
                            <Highlight terms={item.matched} text={item.title} />
                          </span>
                          {forum ? (
                            <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs leading-relaxed">
                              <ForumIcon
                                className="size-4 rounded-sm text-[0.625rem] [&_svg]:size-2.5"
                                color={forum.metadata.color}
                                icon={forum.metadata.icon}
                              />
                              <span className="truncate">{forum.name}</span>
                            </span>
                          ) : null}
                        </span>
                        <ArrowUpRightIcon
                          aria-hidden="true"
                          className="text-muted-foreground mt-1 size-4 shrink-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                          weight="duotone"
                        />
                        <span className="sr-only">{t("new_tab")}</span>
                      </HrefLink>
                    </m.li>
                  );
                })}
              </ul>
            </m.section>
          ) : null}
        </AnimatePresence>
      </MotionFeatures>
      <span aria-live="polite" className="sr-only">
        {open ? t("count", { count: items.length }) : ""}
      </span>
    </div>
  );
};
