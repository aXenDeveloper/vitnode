import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowRightIcon,
  BooksIcon,
  ClockIcon,
  GraduationCapIcon,
  MagnifyingGlassIcon,
  ChalkboardTeacherIcon,
  StarIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Card as UiCard, CardContent } from "@vitnode/core/components/ui/card";
import { Input } from "@vitnode/core/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@vitnode/core/components/ui/progress";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { useTranslations } from "use-intl";

import type { CatalogSearch } from "@/catalog-search";
import type { Card } from "@/contracts";

import { Cover } from "@/cover";
import { pageSize, pathFor, type Filters, type Discovery } from "@/discovery";

import {
  catalogHref,
  courseHref,
  enrolledHref,
  itemHref,
  Screen,
  warm,
} from "./shell";
export const route = defineRoute<undefined, CatalogSearch>({
  load: async ({ context, search }) =>
    await warm(context.queryClient, {
      type: "catalog",
      filters: { ...search, mine: false },
    }),
  head: ({ t }) => ({ title: t("@vitnode/course.learn.catalog") }),
});
function Tile({ course, category }: { course: Card; category?: string }) {
  const t = useTranslations("@vitnode/course.learn");
  const d = useTranslations("@vitnode/course.discover");
  const path = courseHref(course.id);
  return (
    <UiCard render={<li />} className="group relative hover:shadow-md">
      <CardContent className="flex flex-col overflow-hidden p-0">
        <Cover cover={course.cover} />
        <div className="flex flex-1 flex-col gap-3 p-5">
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs font-medium">
            {category && (
              <Badge variant="secondary">{category}</Badge>
            )}
            {course.level}
            <span className="ms-auto flex items-center gap-1">
              <ClockIcon className="size-4" aria-hidden />
              {t("minutes", { n: course.minutes })}
            </span>
          </div>
          <h2 className="text-xl leading-tight font-semibold tracking-tight">
            <HrefLink
              className="group-hover:underline after:absolute after:inset-0"
              href={path}
              {...sharedItemPart(path, "title")}
            >
              {course.title}
            </HrefLink>
          </h2>
          <p className="text-muted-foreground line-clamp-3 text-sm leading-relaxed">
            {course.description}
          </p>
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm">
            {course.author && (
              <span className="max-w-40 truncate">{course.author}</span>
            )}
            {!!course.ratings && (
              <span className="ms-auto flex items-center gap-1 font-medium">
                <StarIcon weight="fill" className="text-warn" aria-hidden />
                {course.average?.toFixed(1)} ({course.ratings})
              </span>
            )}
          </div>
          {course.enrolled && (
            <Progress value={course.progress}>
              <ProgressLabel>{t("progress")}</ProgressLabel>
              <ProgressValue />
            </Progress>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
            <span className="text-muted-foreground">
              {d("learners", { n: course.students ?? 0 })}
            </span>
            {course.enrolled && course.resumeId ? (
              <HrefLink
                className={buttonVariants({
                  variant: "outline",
                  className: "relative",
                })}
                href={itemHref(course.id, course.resumeId)}
              >
                {t("resume")}
                <ArrowRightIcon aria-hidden />
              </HrefLink>
            ) : (
              <span className="flex items-center gap-1 font-medium">
                {t("overview")}
                <ArrowRightIcon className="size-4 rtl:rotate-180" aria-hidden />
              </span>
            )}
          </div>
        </div>
      </CardContent>
    </UiCard>
  );
}
function Controls({
  meta,
  filters,
  update,
}: {
  meta: Discovery;
  filters: Filters;
  update: (v: Filters) => void;
}) {
  const t = useTranslations("@vitnode/course.discover");
  const selected = meta.categories.find(c => c.id === filters.category);
  return (
    <>
      <div className="flex flex-wrap gap-2 max-sm:[&>button]:px-2">
        <Button
          aria-pressed={!filters.category}
          variant={!filters.category ? "default" : "outline"}
          onClick={() => update({ category: undefined })}
        >
          {t("all")}
        </Button>
        {meta.categories.map(c => (
          <Button
            key={c.id}
            variant={filters.category === c.id ? "default" : "outline"}
            aria-pressed={filters.category === c.id}
            className="h-auto min-h-9 max-w-full whitespace-normal"
            onClick={() => update({ category: c.id })}
          >
            {pathFor(c, meta.categories)}
          </Button>
        ))}
      </div>
      {selected?.description && (
        <p className="text-muted-foreground">{selected.description}</p>
      )}
      <div className="grid grid-cols-2 items-center gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <form
          className="col-span-2 flex min-w-0 gap-2 lg:col-span-1"
          onSubmit={event => {
            event.preventDefault();
            const q = new FormData(event.currentTarget).get("q");
            update({
              q: typeof q === "string" && q.trim() ? q.trim() : undefined,
            });
          }}
        >
          <Input
            key={filters.q}
            type="search"
            defaultValue={filters.q}
            name="q"
            maxLength={160}
            placeholder={t("search")}
            aria-label={t("search")}
          />
          <Button type="submit" className="shrink-0" aria-label={t("find")}>
            <MagnifyingGlassIcon aria-hidden />
          </Button>
        </form>
        {(["level", "language"] as const).map(field => (
          <NativeSelect
            key={field}
            aria-label={t(field)}
            className="w-full"
            value={filters[field] ?? ""}
            onChange={event =>
              update({ [field]: event.target.value || undefined })
            }
          >
            <NativeSelectOption value="">{t(field)}</NativeSelectOption>
            {(field === "level" ? meta.levels : meta.languages).map(v => (
              <NativeSelectOption key={v} value={v}>
                {field === "language" ? v.toUpperCase() : v}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ))}
        <NativeSelect
          aria-label={t("sort")}
          className="w-full"
          value={filters.sort ?? "recent"}
          onChange={e => update({ sort: e.target.value as Filters["sort"] })}
        >
          {(["recent", "rated", "popular", "short"] as const).map(v => (
            <NativeSelectOption key={v} value={v}>
              {t(v)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <div className="flex flex-wrap items-center justify-between gap-1 max-lg:col-start-1 max-lg:row-start-3 lg:col-span-full">
          <span role="status" className="text-muted-foreground text-sm">
            {t("total", { n: meta.total })}
          </span>
          {[filters.q, filters.category, filters.language, filters.level].some(
            Boolean,
          ) && (
            <Button
              variant="ghost"
              onClick={() =>
                update({
                  level: undefined,
                  category: undefined,
                  language: undefined,
                  q: undefined,
                })
              }
            >
              {t("clear")}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
export function Library({
  mine,
  search,
  navigate,
}: Pick<
  PluginRoutePageProps<undefined, CatalogSearch>,
  "search" | "navigate"
> & { mine: boolean }) {
  const t = useTranslations("@vitnode/course.learn");
  const d = useTranslations("@vitnode/course.discover");
  const filters = { ...search, mine };
  const update = (patch: CatalogSearch) =>
    void navigate({
      search: { ...search, page: undefined, ...patch },
      resetScroll: false,
    });
  return (
    <Screen
      read={{ type: "catalog", filters }}
      back={mine ? { href: catalogHref, label: t("back_catalog") } : undefined}
    >
      {({ data }) => {
        const meta = data.discovery;
        if (!meta) return null;
        const names = new Map(meta.categories.map(c => [c.id, c.name]));
        return (
          <>
            <header className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-3xl font-semibold tracking-tight text-balance">
                {mine ? t("mine") : t("catalog")}
              </h1>
              <div className="flex flex-wrap gap-2">
                {meta.teaching && (
                  <HrefLink
                    className={buttonVariants({ variant: "outline" })}
                    href="/courses/me/teaching"
                  >
                    <ChalkboardTeacherIcon weight="duotone" aria-hidden />
                    {d("teach")}
                  </HrefLink>
                )}
                {!mine && (
                  <HrefLink
                    className={buttonVariants({ variant: "outline" })}
                    href={enrolledHref}
                  >
                    <GraduationCapIcon aria-hidden weight="duotone" />
                    {t("mine")}
                  </HrefLink>
                )}
              </div>
            </header>
            <Controls meta={meta} filters={filters} update={update} />
            {data.courses.length ? (
              <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {data.courses.map(course => (
                  <Tile
                    key={course.id}
                    course={course}
                    category={names.get(course.categoryId ?? 0)}
                  />
                ))}
              </ul>
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-xl border py-10">
                <BooksIcon className="size-8" weight="duotone" aria-hidden />
                {filters.q ||
                filters.category ||
                filters.language ||
                filters.level
                  ? d("none")
                  : mine
                    ? t("empty_mine")
                    : t("empty")}
              </div>
            )}
            {meta.total > pageSize && (
              <div className="flex items-center justify-center gap-4">
                <Button
                  variant="outline"
                  disabled={meta.page === 1}
                  onClick={() => update({ page: meta.page - 1 })}
                >
                  {d("prev")}
                </Button>
                {meta.page} / {Math.ceil(meta.total / pageSize)}
                <Button
                  variant="outline"
                  disabled={meta.total <= meta.page * pageSize}
                  onClick={() => update({ page: meta.page + 1 })}
                >
                  {d("next")}
                </Button>
              </div>
            )}
          </>
        );
      }}
    </Screen>
  );
}
const Catalog = (props: PluginRoutePageProps<undefined, CatalogSearch>) => (
  <Library {...props} mine={false} />
);
export default Catalog;
