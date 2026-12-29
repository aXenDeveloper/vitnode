import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  BooksIcon,
  CopyIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { lazy, Suspense } from "react";
import { useLocale } from "use-intl";

import type { CourseSearch } from "@/admin/search";
import type { AdminState, CourseDraft } from "@/contracts";

import { useBuilder } from "@/admin/fields";
import { Categories } from "@/admin/metadata";
import { blankCourse } from "@/admin/model";
import { admin } from "@/client";

const Workspace = lazy(async () => import("@/admin/workspace"));
const BreadcrumbLabel = () => {
  const t = useBuilder();
  return <span>{t("courses")}</span>;
};

const Breadcrumb = () => (
  <RouteMessages namespaces={["@vitnode/course.admin.builder"]}>
    <BreadcrumbLabel />
  </RouteMessages>
);

export const route = defineRoute<undefined, CourseSearch>({
  breadcrumb: Breadcrumb,
  head: ({ t }) => ({
    title: t("@vitnode/course.admin.nav.courses"),
    robots: "noindex, nofollow",
  }),
});

const home = "/admin/courses";

const CourseList = ({
  courses,
  canManageCategories,
}: {
  courses: AdminState["courses"];
  canManageCategories: boolean;
}) => {
  const t = useBuilder();
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {t("courses")}
        </h1>
        <div className="flex flex-wrap gap-2">
          <HrefLink
            href={home + "?course=sample"}
            className={buttonVariants({ variant: "outline" })}
          >
            <CopyIcon aria-hidden weight="duotone" />
            {t("sampleCourse")}
          </HrefLink>
          <HrefLink href={home + "?course=new"} className={buttonVariants()}>
            <PlusIcon aria-hidden />
            {t("new")}
          </HrefLink>
        </div>
      </header>
      {canManageCategories && <Categories />}
      {courses.length ? (
        <ul className="bg-card text-card-foreground flex flex-col divide-y rounded-xl border">
          {courses.map(course => (
            <li key={course.id}>
              <HrefLink
                href={home + "?course=" + String(course.id)}
                className="hover:bg-muted focus-visible:ring-ring flex min-h-16 flex-wrap items-center gap-3 p-4 focus-visible:ring-2"
              >
                <BooksIcon
                  aria-hidden
                  weight="duotone"
                  className="text-muted-foreground size-5"
                />
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                  {course.title}
                </span>
                <span className="text-muted-foreground text-sm">
                  {course.version
                    ? `${t("live")} · v${course.version}`
                    : t("draft")}
                </span>
                <ArrowRightIcon className="size-4 rtl:rotate-180" aria-hidden />
              </HrefLink>
            </li>
          ))}
        </ul>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BooksIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>{t("noCourses")}</EmptyTitle>
            <EmptyDescription>{t("noCoursesTip")}</EmptyDescription>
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

const AdminCourses = ({
  search,
  navigate,
}: PluginRoutePageProps<undefined, CourseSearch>) => {
  const t = useBuilder();
  const locale = useLocale();
  const id = search.course;
  const query = useQuery({
    queryKey: ["@vitnode/course", "admin", id ?? "list", locale],
    queryFn: async () => {
      if (typeof id === "number")
        return await admin({ type: "edit", courseId: id });
      const data = await admin({ type: "list" });
      if (!id) return data;
      const draft: CourseDraft =
        id === "sample"
          ? (await import("@/demo")).demoCourse
          : blankCourse(locale);
      return { ...data, course: { id: 0, version: 0, revision: 0, draft } };
    },
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return (
    <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5 p-3 sm:p-6">
      {id !== undefined && (
        <HrefLink
          className="text-muted-foreground inline-flex min-h-11 items-center gap-2 self-start text-sm underline-offset-4 hover:underline"
          data-page-transition="back"
          href={home}
        >
          <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
          {t("back")}
        </HrefLink>
      )}
      {query.isPending ? (
        <Pending />
      ) : !query.data || (id && !query.data.course) ? (
        <Empty role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BooksIcon weight="duotone" aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("loadError")}</EmptyTitle>
            <EmptyDescription>
              {t(query.error?.cause === 403 ? "denied" : "errorDesc")}
            </EmptyDescription>
          </EmptyHeader>
          {query.error?.cause !== 403 && (
            <Button
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <ArrowClockwiseIcon aria-hidden />
              {t("retry")}
            </Button>
          )}
        </Empty>
      ) : (
        <>
          {query.isError && <Alert variant="warning">{t("loadError")}</Alert>}
          {query.data.course ? (
            <Suspense fallback={<Pending />}>
              <Workspace
                key={id}
                initial={query.data.course}
                permissions={query.data.permissions}
                open={async course =>
                  navigate({ search: { course }, resetScroll: false })
                }
              />
            </Suspense>
          ) : (
            <CourseList
              courses={query.data.courses}
              canManageCategories={query.data.permissions.includes("all")}
            />
          )}
        </>
      )}
    </main>
  );
};
export default AdminCourses;
