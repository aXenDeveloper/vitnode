import {
  ArrowRightIcon,
  BooksIcon,
  ClockIcon,
  GraduationCapIcon,
} from "@phosphor-icons/react/ssr";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyMedia,
} from "@vitnode/core/components/ui/empty";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@vitnode/core/components/ui/progress";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { useTranslations } from "use-intl";

import {
  catalogHref,
  courseHref,
  enrolledHref,
  itemHref,
  Screen,
  warm,
} from "./shell";

export const route = defineRoute<undefined>({
  load: async ({ context }) =>
    await warm(context.queryClient, { type: "catalog" }),
  head: ({ t }) => ({ title: t("@vitnode/course.learn.catalog") }),
});

export const Library = ({ mine }: { mine: boolean }) => {
  const t = useTranslations("@vitnode/course.learn");
  return (
    <Screen
      read={{ type: "catalog" }}
      back={mine ? { href: catalogHref, label: t("back_catalog") } : undefined}
    >
      {({ data }) => {
        const courses = mine
          ? data.courses.filter(course => course.enrolled)
          : data.courses;
        return (
          <>
            <header className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-3xl font-semibold tracking-tight text-balance">
                {mine ? t("mine") : t("catalog")}
              </h1>
              {!mine && (
                <HrefLink
                  className={buttonVariants({ variant: "outline" })}
                  href={enrolledHref}
                >
                  <GraduationCapIcon aria-hidden weight="duotone" />
                  {t("mine")}
                </HrefLink>
              )}
            </header>
            {courses.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BooksIcon aria-hidden weight="duotone" />
                  </EmptyMedia>
                  <EmptyTitle>{mine ? t("empty_mine") : t("empty")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            ) : (
              <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {courses.map(course => {
                  const path = courseHref(course.id);
                  return (
                    <Card key={course.id} render={<li />} interactive>
                      <CardHeader>
                        <CardIcon>
                          <BooksIcon aria-hidden weight="duotone" />
                        </CardIcon>
                        <CardTitle
                          className="text-base leading-snug"
                          render={<h2 />}
                        >
                          <HrefLink
                            href={path}
                            {...sharedItemPart(path, "title")}
                          >
                            {course.title}
                          </HrefLink>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-4">
                        <div className="text-muted-foreground flex flex-wrap items-center gap-2">
                          {course.level}
                          <ClockIcon
                            className="size-4"
                            aria-hidden
                            weight="duotone"
                          />
                          {t("minutes", { n: course.minutes })}
                        </div>
                        <p className="line-clamp-4 leading-relaxed">
                          {course.description}
                        </p>
                        {course.enrolled && (
                          <Progress value={course.progress} className="mt-auto">
                            <ProgressLabel>{t("progress")}</ProgressLabel>
                            <ProgressValue />
                          </Progress>
                        )}
                      </CardContent>
                      <CardFooter>
                        {course.enrolled && course.resumeId ? (
                          <HrefLink
                            className={buttonVariants({ variant: "outline" })}
                            href={itemHref(course.id, course.resumeId)}
                          >
                            <ArrowRightIcon
                              aria-hidden
                              className="rtl:rotate-180"
                            />
                            {t("resume")}
                          </HrefLink>
                        ) : (
                          <span className="text-muted-foreground flex min-h-10 items-center gap-2">
                            {t("overview")}
                            <ArrowRightIcon
                              className="rtl:rotate-180"
                              aria-hidden
                            />
                          </span>
                        )}
                      </CardFooter>
                    </Card>
                  );
                })}
              </ul>
            )}
          </>
        );
      }}
    </Screen>
  );
};
const Catalog = () => <Library mine={false} />;
export default Catalog;
