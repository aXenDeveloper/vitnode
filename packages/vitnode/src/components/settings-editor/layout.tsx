import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { getBy, useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { AutoFormSubmitButton } from "@/components/form/auto-form";
import {
  SettingsHighlight,
  SettingsNoResults,
  SettingsSearchContext,
  SettingsSearchInput,
} from "@/components/settings-panel/search";
import { Button } from "@/components/ui/button";
import { useFormApi } from "@/components/ui/form";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { ValueSwap } from "@/components/ui/value-swap";

import { SettingSearchMatch, sameValue } from "./row";

export interface SettingsEditorSection {
  description?: React.ReactNode;
  /** AutoForm field ids, in display order. */
  fields: string[];
  /** Ids rendered by a field above (its nested fields); they count as changes here. */
  nested?: string[];
  title: string;
}

export interface SettingsEditorCategory {
  icon: PhosphorIcon;
  id: string;
  label: string;
  sections: SettingsEditorSection[];
}

const anchorOf = (id: string) => `settings-editor-${id}`;

/** Field ids whose value differs from the one the form opened with. */
const useChangedFields = (ids: string[]) => {
  const { form } = useFormApi();
  const changed = useSelector(form.store, state =>
    ids
      .filter(
        id =>
          !sameValue(
            getBy(state.values, id),
            getBy(form.options.defaultValues, id),
          ),
      )
      .join("\n"),
  );

  return changed ? changed.split("\n") : [];
};

/** Grows in from half size, leaves a little faster; opacity only under reduced motion. */
const POP_IN =
  "ease-fluid scale-50 opacity-0 transition-[opacity,scale] duration-150 data-on:scale-100 data-on:opacity-100 data-on:duration-200 motion-reduce:scale-100";

/**
 * Follows the long scroll: the category whose heading last passed the top of
 * the pane is active. A click scrolls there and holds the highlight on the
 * clicked item until the scroll settles, so it does not flicker past the
 * categories in between. The pane's scroll is the external store and the
 * snapshot is the active id, read from the headings' positions. The pane
 * comes from a callback ref, because the dialog mounts its content after
 * this hook's first render.
 */
const useScrollSpy = (
  pane: HTMLDivElement | null,
  order: string[],
  enabled: boolean,
) => {
  const locked = React.useRef<null | string>(null);
  const notify = React.useRef<() => void>(undefined);
  const unlockTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (!pane || !enabled) return () => {};
      let frame = 0;
      const onScroll = () => {
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          onChange();
        });
      };
      const onScrollEnd = () => {
        locked.current = null;
      };

      notify.current = onChange;
      pane.addEventListener("scroll", onScroll, { passive: true });
      pane.addEventListener("scrollend", onScrollEnd);

      return () => {
        notify.current = undefined;
        pane.removeEventListener("scroll", onScroll);
        pane.removeEventListener("scrollend", onScrollEnd);
        cancelAnimationFrame(frame);
      };
    },
    [enabled, pane],
  );

  const getSnapshot = () => {
    if (locked.current) return locked.current;
    if (!pane || !enabled) return order[0];
    if (pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 2) {
      return order[order.length - 1];
    }
    const top = pane.getBoundingClientRect().top;
    let current = order[0];
    for (const id of order) {
      const element = document.getElementById(anchorOf(id));
      if (element && element.getBoundingClientRect().top - top <= 96) {
        current = id;
      }
    }

    return current;
  };

  const active = React.useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => order[0],
  );

  const scrollTo = (id: string) => {
    const element = document.getElementById(anchorOf(id));
    if (!pane || !element) return;
    locked.current = id;
    notify.current?.();
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    pane.scrollTo({
      behavior: reduce ? "auto" : "smooth",
      top:
        element.getBoundingClientRect().top -
        pane.getBoundingClientRect().top +
        pane.scrollTop -
        24,
    });
    // Browsers without `scrollend`, or a pane already at that spot.
    clearTimeout(unlockTimer.current);
    unlockTimer.current = setTimeout(() => {
      locked.current = null;
    }, 900);
  };

  return { active, scrollTo };
};

/**
 * The sidebar's pills. The active one slides as the scroll moves (200ms,
 * ease-in-out: an on-screen move); the hover one slides between items under
 * the mouse but only fades when entering or leaving the sidebar, so it never
 * flies in from a stale spot. Only where the sidebar is a column.
 */
const NavPill = ({
  className,
  itemId,
  nav,
  visible,
}: {
  className: string;
  itemId: null | string;
  /** From a callback ref: a ref object would still be empty when this mounts. */
  nav: HTMLElement | null;
  visible: boolean;
}) => {
  const ref = React.useRef<HTMLSpanElement>(null);
  const wasShown = React.useRef(false);

  React.useLayoutEffect(() => {
    const pill = ref.current;
    if (!pill || !nav) return;

    const place = (slide: boolean) => {
      const item = itemId
        ? nav.querySelector<HTMLElement>(`[data-nav="${itemId}"]`)
        : null;
      // An item without size is still being laid out (the dialog opening).
      if (!item?.offsetHeight || !visible) {
        wasShown.current = false;
        pill.style.opacity = "0";

        return;
      }
      pill.style.transitionProperty =
        slide && wasShown.current ? "transform, opacity" : "opacity";
      pill.style.height = `${item.offsetHeight}px`;
      pill.style.transform = `translateY(${item.offsetTop}px)`;
      pill.style.opacity = "1";
      wasShown.current = true;
    };

    place(true);
    // The first pass can run before the dialog has laid the sidebar out, and
    // the sidebar can change size later: place the pill again, without a slide.
    const observer = new ResizeObserver(() => {
      place(false);
    });
    observer.observe(nav);

    return () => {
      observer.disconnect();
    };
  }, [itemId, nav, visible]);

  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-1 top-0 hidden rounded-md opacity-0 transition-opacity ease-[cubic-bezier(0.645,0.045,0.355,1)] motion-reduce:transition-opacity! @xl/settings-editor:block",
        className,
      )}
      ref={ref}
    />
  );
};

const NavDot = ({ count }: { count: number }) => {
  const t = useTranslations("admin.settings_editor");

  return (
    <span
      aria-label={count ? t("unsaved_count", { count }) : undefined}
      className={cn("bg-warn ms-auto size-1.5 shrink-0 rounded-full", POP_IN)}
      data-on={count ? "" : undefined}
      role={count ? "img" : undefined}
    />
  );
};

const Footer = ({
  changedCount,
  submitDisabled,
  submitLabel,
}: {
  changedCount: number;
  submitDisabled: boolean;
  submitLabel: React.ReactNode;
}) => {
  const t = useTranslations("admin.settings_editor");
  const { form } = useFormApi();
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);
  const isDirty = changedCount > 0;

  return (
    <div className="bg-muted/40 flex flex-wrap items-center gap-3 border-t px-4 py-3 sm:px-6">
      <span
        className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm"
        role="status"
      >
        <span
          aria-hidden
          className={cn("bg-warn size-1.5 shrink-0 rounded-full", POP_IN)}
          data-on={isDirty ? "" : undefined}
        />
        <ValueSwap swapKey={isDirty ? "dirty" : "clean"}>
          {isDirty ? (
            <span className="text-foreground inline-flex items-center gap-1">
              <SlidingNumber value={changedCount} />
              {t("unsaved_suffix", { count: changedCount })}
            </span>
          ) : (
            t("no_changes")
          )}
        </ValueSwap>
      </span>
      <div className="ms-auto flex items-center gap-2">
        <Button
          disabled={!isDirty || isSubmitting}
          onClick={() => {
            form.reset();
          }}
          type="button"
          variant="ghost"
        >
          <ArrowCounterClockwiseIcon aria-hidden />
          <span className="max-[24rem]:sr-only">{t("discard")}</span>
        </Button>
        <AutoFormSubmitButton disabled={!isDirty || submitDisabled}>
          {submitLabel}
        </AutoFormSubmitButton>
      </div>
    </div>
  );
};

const matches = (text: React.ReactNode, query: string) =>
  typeof text === "string" && text.toLowerCase().includes(query);

/**
 * A settings editor's body, as an `AutoForm` `layout`: a sidebar with search
 * and the categories, every category in one long scroll that the sidebar
 * follows, each section a card of rows, and a footer with the count of
 * unsaved changes, Discard and Submit. Search keeps only the rows whose text
 * matches and marks the match.
 */
export const SettingsEditorLayout = ({
  categories,
  label,
  noResultsHint,
  rendered,
  searchText,
  submitDisabled = false,
  submitLabel,
}: {
  categories: SettingsEditorCategory[];
  /** Names the sidebar for screen readers, such as "Role settings". */
  label: string;
  /** What to try when no setting matches the search. */
  noResultsHint: string;
  /** AutoForm's rendered fields, by id. Hidden fields are absent. */
  rendered: Record<string, React.ReactNode>;
  /** The words each field can be found by: its label, description and nested fields. */
  searchText: Record<string, string[]>;
  /** Blocks saving for now, e.g. while a file uploads. */
  submitDisabled?: boolean;
  submitLabel: React.ReactNode;
}) => {
  const t = useTranslations("admin.settings_editor");
  const [query, setQuery] = React.useState("");
  const [pane, setPane] = React.useState<HTMLDivElement | null>(null);
  const [hovered, setHovered] = React.useState<null | string>(null);
  const [nav, setNav] = React.useState<HTMLElement | null>(null);
  const trimmed = query.trim().toLowerCase();
  const isSearching = trimmed.length > 0;
  const order = categories.map(category => category.id);
  const { active, scrollTo } = useScrollSpy(pane, order, !isSearching);

  const idsOf = (sections: SettingsEditorSection[]) =>
    sections.flatMap(section => [...section.fields, ...(section.nested ?? [])]);
  const allFields = idsOf(categories.flatMap(category => category.sections));
  const changed = new Set(useChangedFields(allFields));

  const shown = categories
    .map(category => ({
      ...category,
      sections: category.sections
        .map(section => {
          const showAll =
            !isSearching ||
            matches(category.label, trimmed) ||
            matches(section.title, trimmed) ||
            matches(section.description, trimmed);
          return {
            ...section,
            fields: section.fields.flatMap(id => {
              if (rendered[id] === undefined) return [];
              const match = isSearching
                ? searchText[id]?.find(text => matches(text, trimmed))
                : undefined;
              return showAll || match ? [{ id, match }] : [];
            }),
          };
        })
        .filter(section => section.fields.length),
    }))
    .filter(category => category.sections.length);

  return (
    <SettingsSearchContext value={trimmed}>
      <div className="@container/settings-editor">
        <div className="grid h-[min(42rem,calc(100dvh-min(6rem,12dvh)-9.5rem))] grid-rows-[auto_minmax(0,1fr)] @xl/settings-editor:grid-cols-[13rem_minmax(0,1fr)] @xl/settings-editor:grid-rows-1 @3xl/settings-editor:grid-cols-[16rem_minmax(0,1fr)]">
          <aside className="bg-muted/50 flex min-h-0 min-w-0 flex-col gap-3 border-b p-3 @xl/settings-editor:border-e @xl/settings-editor:border-b-0 dark:bg-black/15">
            <SettingsSearchInput
              label={t("search")}
              onValueChange={setQuery}
              value={query}
            />

            <nav
              aria-label={label}
              className="relative -m-1 flex min-h-0 gap-1 overflow-x-auto p-1 @xl/settings-editor:flex-col @xl/settings-editor:overflow-x-hidden @xl/settings-editor:overflow-y-auto"
              onPointerLeave={() => {
                setHovered(null);
              }}
              ref={setNav}
            >
              {/* `NavPill` names the properties: `transition-opacity`, plus the transform. */}
              {/* react-doctor-disable-next-line react-doctor/no-transition-all */}
              <NavPill
                className="bg-foreground/5 duration-150"
                itemId={hovered}
                nav={nav}
                visible={hovered !== null}
              />
              {/* react-doctor-disable-next-line react-doctor/no-transition-all */}
              <NavPill
                className="bg-card ring-foreground/10 shadow-xs ring-1 duration-200 dark:bg-white/10"
                itemId={active}
                nav={nav}
                visible={!isSearching}
              />
              {categories.map(category => {
                const Icon = category.icon;
                const isActive = !isSearching && active === category.id;
                const count = idsOf(category.sections).filter(id =>
                  changed.has(id),
                ).length;

                return (
                  <button
                    aria-current={isActive ? "location" : undefined}
                    className={cn(
                      "text-foreground/75 hover:text-foreground focus-visible:ring-ring/50 @max-xl/settings-editor:hover:bg-muted relative flex shrink-0 items-center gap-3 rounded-md px-3 py-2 text-start text-sm transition-[color,scale] duration-150 ease-out outline-none focus-visible:ring-3 motion-safe:active:scale-[0.97] pointer-coarse:py-3",
                      isActive &&
                        "text-foreground @max-xl/settings-editor:bg-muted",
                    )}
                    data-nav={category.id}
                    key={category.id}
                    onClick={() => {
                      if (!isSearching) {
                        scrollTo(category.id);

                        return;
                      }
                      setQuery("");
                      // Let the full list render before scrolling to it.
                      requestAnimationFrame(() => {
                        scrollTo(category.id);
                      });
                    }}
                    onPointerEnter={event => {
                      if (event.pointerType === "mouse")
                        setHovered(category.id);
                    }}
                    type="button"
                  >
                    <Icon
                      aria-hidden
                      className="size-4 shrink-0"
                      weight="duotone"
                    />
                    <span>
                      <SettingsHighlight text={category.label} />
                    </span>
                    <NavDot count={count} />
                  </button>
                );
              })}
            </nav>
          </aside>

          <div
            className="min-h-0 min-w-0 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6"
            ref={setPane}
          >
            {shown.length ? (
              <div className="flex flex-col gap-14">
                {shown.map(category => {
                  const Icon = category.icon;

                  return (
                    <section
                      aria-labelledby={`${anchorOf(category.id)}-title`}
                      className="flex scroll-mt-6 flex-col gap-8"
                      id={anchorOf(category.id)}
                      key={category.id}
                    >
                      <h3
                        className="flex items-center gap-2.5 text-lg font-semibold"
                        id={`${anchorOf(category.id)}-title`}
                      >
                        <span className="bg-muted flex size-8 items-center justify-center rounded-md">
                          <Icon
                            aria-hidden
                            className="size-4"
                            weight="duotone"
                          />
                        </span>
                        <span>
                          <SettingsHighlight text={category.label} />
                        </span>
                      </h3>
                      {category.sections.map(section => (
                        <section className="flex flex-col" key={section.title}>
                          <h4 className="text-base font-semibold text-balance">
                            <SettingsHighlight text={section.title} />
                          </h4>
                          {!!section.description && (
                            <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
                              {typeof section.description === "string" ? (
                                <SettingsHighlight text={section.description} />
                              ) : (
                                section.description
                              )}
                            </p>
                          )}
                          <div className="@container/setting-row mt-3">
                            <div className="bg-card flex flex-col divide-y rounded-xl border px-4 shadow-xs @xl/setting-row:px-5">
                              {section.fields.map(({ id, match }) => (
                                <SettingSearchMatch key={id} value={match}>
                                  {rendered[id]}
                                </SettingSearchMatch>
                              ))}
                            </div>
                          </div>
                        </section>
                      ))}
                    </section>
                  );
                })}
              </div>
            ) : (
              <SettingsNoResults
                description={noResultsHint}
                title={t("no_results", { query: query.trim() })}
              />
            )}
          </div>
        </div>
      </div>
      <Footer
        changedCount={changed.size}
        submitDisabled={submitDisabled}
        submitLabel={submitLabel}
      />
    </SettingsSearchContext>
  );
};
