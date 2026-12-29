import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowRightIcon,
  BookOpenIcon,
  ClockIcon,
  GraduationCapIcon,
  SignInIcon,
} from "@phosphor-icons/react/ssr";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Cover } from "@/cover";
import { Materials } from "@/materials";

import { Curriculum } from "./curriculum";
import { Ratings } from "./opinions";
import { Results, ReviewLinks } from "./results";
import { catalogHref, courseHref, itemHref, Screen, warm } from "./shell";

export const route = defineRoute<undefined>({
  load: async ({ context, params }) =>
    await warm(context.queryClient, {
      type: "view",
      courseId: Number(params.id),
    }),
  head: ({ t }) => ({
    title: t("@vitnode/course.learn.overview"),
    robots: "noindex, nofollow",
  }),
});

const CoursePage = ({ params }: PluginRoutePageProps) => {
  const t = useTranslations("@vitnode/course.learn");
  const courseId = Number(params.id);
  return (
    <Screen
      read={{ type: "view", courseId }}
      back={{ href: catalogHref, label: t("back_catalog") }}
    >
      {({ data, send, busy, member }) => {
        const course = data.course;
        if (!course) return <p role="alert">{t("load_error")}</p>;
        const items = course.sections.flatMap(section => section.items);
        const resume =
          items.find(item => item.id === course.resumeId && !item.locked) ??
          items.find(item => !item.locked && !item.done) ??
          items[0];
        const enroll = async () => {
          try {
            await send({ type: "enroll", courseId });
            toast.success(t("enrolled"), { description: course.title });
          } catch {
            toast.error(t("enroll_error"), { description: t("load_details") });
          }
        };
        return (
          <>
            <header className="grid items-center gap-5 md:grid-cols-[1fr_38%]">
              <div className="flex min-w-0 flex-col gap-4">
                <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
                  <GraduationCapIcon
                    weight="duotone"
                    aria-hidden
                    className="size-5"
                  />
                  {course.level} <ClockIcon aria-hidden weight="duotone" />
                  {t("minutes", { n: course.minutes })}
                </div>
                <h1
                  className="w-fit text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
                  {...sharedPagePart("title")}
                >
                  {course.title}
                </h1>
                <p className="text-muted-foreground max-w-2xl leading-relaxed whitespace-pre-wrap">
                  {course.description}
                </p>
                <div>
                  {course.enrolled ? (
                    resume &&
                    (data.reviews?.length && !data.active ? (
                      <a className={buttonVariants()} href="#course-review">
                        <BookOpenIcon aria-hidden weight="duotone" />
                        {t("review")}
                      </a>
                    ) : (
                      <HrefLink
                        className={buttonVariants()}
                        href={itemHref(courseId, resume.id)}
                      >
                        <ArrowRightIcon
                          aria-hidden
                          className="rtl:rotate-180"
                        />
                        {data.active
                          ? t("resume_test")
                          : course.resumeId
                            ? t("resume")
                            : t("begin")}
                      </HrefLink>
                    ))
                  ) : !member ? (
                    <HrefLink
                      href={`/login?returnTo=${encodeURIComponent(courseHref(courseId))}`}
                      className={buttonVariants()}
                    >
                      <SignInIcon aria-hidden weight="duotone" />
                      {t("login")}
                    </HrefLink>
                  ) : course.canEnroll ? (
                    <Button onClick={enroll} isLoading={busy}>
                      <GraduationCapIcon aria-hidden weight="duotone" />
                      {t("enroll")}
                    </Button>
                  ) : (
                    <p className="text-muted-foreground">{t("restricted")}</p>
                  )}
                </div>
              </div>
              <Cover
                className="row-start-1 rounded-xl md:col-start-2"
                cover={course.cover}
              />
            </header>
            {course.enrolled && !data.active && (
              <Materials courseId={course.id} />
            )}
            <div className="grid items-start gap-6 md:grid-cols-2">
              <section className="flex flex-col gap-4">
                <h2 className="text-xl font-semibold">{t("program")}</h2>
                <Curriculum course={course} />
              </section>
              <div className="flex flex-col gap-6">
                <ReviewLinks reviews={data.reviews} courseId={courseId} />
                <Results attempts={data.history ?? []} />
              </div>
            </div>
            {data.opinions && (
              <Ratings
                courseId={course.id}
                data={data.opinions}
                send={send}
                busy={busy}
              />
            )}
          </>
        );
      }}
    </Screen>
  );
};
export default CoursePage;
