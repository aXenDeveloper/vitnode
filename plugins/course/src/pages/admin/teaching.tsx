import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  BooksIcon,
  CheckSquareIcon,
  CopyIcon,
  GraduationCapIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { lazy, Suspense } from "react";
import { useLocale, useTranslations } from "use-intl";

import type { CourseSearch } from "@/admin/search";
import type { AdminState } from "@/contracts";

import { useBuilder } from "@/admin/fields";
import { blankCourse } from "@/admin/model";
import { instructor } from "@/client";

const Workspace = lazy(async () => import("@/admin/workspace"));
const Reports = lazy(async () => ({
  default: (await import("@/admin/reports")).Reports,
}));
const home = "/courses/me/teaching";

export const route = defineRoute<undefined, CourseSearch>({
  head: ({ t }) => ({
    title: t("@vitnode/course.instructors.title"),
    robots: "noindex, nofollow",
  }),
});

const Dashboard = ({ data }: { data: AdminState }) => {
  const t = useTranslations("@vitnode/course.instructors");
  const labels = useBuilder();
  const canCreate = data.permissions.includes("create");
  const totals = data.courses.reduce(
    (acc, course) => {
      acc.assigned++;
      if (course.version) acc.published++;
      else acc.drafts++;
      acc.learners += course.learners ?? 0;
      acc.completed += course.completed ?? 0;
      acc.pending += course.pending ?? 0;
      return acc;
    },
    {
      assigned: 0,
      published: 0,
      drafts: 0,
      learners: 0,
      completed: 0,
      pending: 0,
    },
  );
  const metrics: (keyof typeof totals)[] = ["assigned", "published", "drafts"];
  if (data.courses.some(course => course.learners !== undefined))
    metrics.push("learners", "completed");
  if (data.courses.some(course => course.pending !== undefined))
    metrics.push("pending");
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {t("title")}
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("description")}
          </p>
        </div>
        {canCreate && (
          <div className="flex flex-wrap gap-2">
            <HrefLink
              href={home + "?course=sample"}
              className={buttonVariants({ variant: "outline" })}
            >
              <CopyIcon weight="duotone" aria-hidden />
              {labels("sampleCourse")}
            </HrefLink>
            <HrefLink href={home + "?course=new"} className={buttonVariants()}>
              <PlusIcon aria-hidden />
              {labels("new")}
            </HrefLink>
          </div>
        )}
      </header>
      {data.courses.length ? (
        <>
          <dl
            aria-label={t("overview")}
            className="bg-card text-card-foreground grid grid-cols-2 gap-4 rounded-xl border p-5 sm:grid-cols-3 lg:flex lg:justify-between"
          >
            {metrics.map(key => (
              <div key={key} className="flex flex-col gap-1">
                <dt className="text-muted-foreground text-sm">{t(key)}</dt>
                <dd className="text-2xl font-semibold">
                  <SlidingNumber value={totals[key]} />
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground text-sm">{t("scope")}</p>
          <ul className="grid gap-4 md:grid-cols-2">
            {data.courses.map(course => {
              const href = home + "?course=" + String(course.id);
              return (
                <li
                  key={course.id}
                  className="bg-card text-card-foreground flex min-w-0 flex-col gap-4 rounded-xl border p-5 shadow-xs"
                >
                  <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
                    <GraduationCapIcon
                      weight="duotone"
                      aria-hidden
                      className="size-5"
                    />
                    {course.role && t(course.role)} ·{" "}
                    {course.version
                      ? `${labels("live")} · v${course.version}`
                      : labels("draft")}
                  </div>
                  <h2 className="text-xl font-semibold text-balance wrap-anywhere">
                    <HrefLink
                      href={href}
                      className="underline-offset-4 hover:underline"
                    >
                      {course.title}
                    </HrefLink>
                  </h2>
                  {course.learners !== undefined && (
                    <div className="text-muted-foreground flex flex-wrap gap-4 text-sm">
                      <span>
                        {t("learners")} · {course.learners}
                      </span>
                      <span>
                        {t("completed")} · {course.completed}
                      </span>
                    </div>
                  )}
                  <div className="mt-auto flex flex-wrap gap-2">
                    <HrefLink
                      className={buttonVariants({ variant: "outline" })}
                      href={href}
                    >
                      <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
                      {t("show")}
                    </HrefLink>
                    {!!course.pending && (
                      <HrefLink
                        className={buttonVariants()}
                        href={href + "&grading=1"}
                      >
                        <CheckSquareIcon weight="duotone" aria-hidden />
                        {t("work")} · {course.pending}
                      </HrefLink>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BooksIcon weight="duotone" aria-hidden />
            </EmptyMedia>
            <EmptyTitle>
              {canCreate ? labels("noCourses") : t("empty")}
            </EmptyTitle>
            <EmptyDescription>
              {canCreate ? labels("noCoursesTip") : t("emptyDesc")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </>
  );
};

const Pending = () => (
  <div className="flex flex-col gap-5">
    <Skeleton className="h-10 w-48" />
    <Skeleton className="h-64 w-full" />
  </div>
);

const Teaching = ({
  search,
  navigate,
}: PluginRoutePageProps<undefined, CourseSearch>) => {
  const t = useTranslations("@vitnode/course.instructors");
  const labels = useBuilder();
  const locale = useLocale();
  const session = useSessionQuery();
  const instructorId = session.data?.user?.id;
  const id = search.course;
  const query = useQuery({
    queryKey: [
      "@vitnode/course",
      "instructor",
      instructorId,
      id ?? "list",
      locale,
    ],
    queryFn: async (): Promise<AdminState> => {
      if (typeof id === "number")
        return instructor({ type: "edit", courseId: id });
      const data = await instructor({ type: "list" });
      if (!id) return data;
      if (!data.permissions.includes("create"))
        throw new Error("Cannot create", { cause: 403 });
      const draft =
        id === "sample"
          ? (await import("@/demo")).demoCourse
          : blankCourse(locale);
      return {
        ...data,
        permissions: ["create", "manage", "publish"],
        course: { id: 0, version: 0, revision: 0, draft },
      };
    },
    enabled: !!instructorId,
    gcTime: 0,
    retry: false,
  });
  return (
    <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5 px-3 py-6 sm:px-6">
      <HrefLink
        href={id ? home : "/courses"}
        className="text-muted-foreground inline-flex min-h-11 items-center gap-2 self-start text-sm underline-offset-4 hover:underline"
        data-page-transition="back"
      >
        <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
        {t(id ? "back" : "catalog")}
      </HrefLink>
      <Suspense fallback={<Pending />}>
        {!instructorId || query.isPending ? (
          <Pending />
        ) : query.isError ? (
          <Empty role="alert">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GraduationCapIcon weight="duotone" aria-hidden />
              </EmptyMedia>
              <EmptyTitle>{labels("loadError")}</EmptyTitle>
              <EmptyDescription>
                {id === "sample" || id === "new"
                  ? t("createDenied")
                  : t("denied")}
              </EmptyDescription>
            </EmptyHeader>
            {query.error.cause !== 403 && (
              <Button
                isLoading={query.isFetching}
                onClick={() => void query.refetch()}
              >
                <ArrowClockwiseIcon aria-hidden />
                {labels("retry")}
              </Button>
            )}
          </Empty>
        ) : query.data.grading ? (
          <>
            <h1 className="text-2xl font-semibold text-balance">
              {query.data.grading.title}
            </h1>
            <Reports
              instructorId={instructorId}
              course={query.data.grading}
              permissions={query.data.permissions}
              tab="grading"
            />
          </>
        ) : query.data.course ? (
          <Workspace
            key={String(id)}
            initial={query.data.course}
            instructorId={instructorId}
            startGrading={search.grading}
            permissions={query.data.permissions}
            open={async course =>
              navigate({ search: { course }, resetScroll: false })
            }
          />
        ) : (
          <Dashboard data={query.data} />
        )}
      </Suspense>
    </main>
  );
};
export default Teaching;
