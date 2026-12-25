import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { ListIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";
import { useState } from "react";
import { useTranslations } from "use-intl";

import { Assessment } from "./assessment";
import { Curriculum } from "./curriculum";
import { Lesson } from "./lesson";
import { Screen, warm, courseHref } from "./shell";

export const route = defineAuthenticatedRoute<undefined>({
  load: async ({ context, params }) =>
    await warm(context.queryClient, {
      type: "view",
      courseId: Number(params.id),
      itemId: params.itemId,
    }),
  head: ({ t }) => ({
    title: t("@vitnode/course.learn.learn"),
    robots: "noindex, nofollow",
  }),
});

const LearnPage = ({ params }: PluginRoutePageProps) => {
  const t = useTranslations("@vitnode/course.learn");
  const courseId = Number(params.id);
  const [sidebar, setSidebar] = useState<boolean>();
  return (
    <Screen
      key={`${courseId}-${params.itemId}`}
      read={{ type: "view", courseId, itemId: params.itemId }}
      back={{ href: courseHref(courseId), label: t("back_course") }}
    >
      {({ data, send, busy }) => {
        const { item, course } = data;
        if (!item || !course) return <p role="alert">{t("load_error")}</p>;
        return (
          <div className="flex min-w-0 flex-col items-start gap-6 lg:flex-row lg:gap-10">
            {!data.active && (
              <aside className="w-full min-w-0 lg:w-auto lg:shrink-0">
                <Button
                  variant="outline"
                  aria-controls="course-curriculum"
                  aria-expanded={sidebar}
                  onClick={() => {
                    const panel = document.getElementById("course-curriculum");
                    setSidebar(!panel?.offsetWidth);
                  }}
                >
                  <ListIcon className="size-5" aria-hidden />
                  {t("program")}
                </Button>
                <div
                  id="course-curriculum"
                  className={
                    sidebar === false
                      ? "hidden"
                      : sidebar
                        ? "pt-4 lg:w-72"
                        : "hidden pt-4 lg:block lg:w-72"
                  }
                >
                  <Curriculum course={course} current={item.id} />
                </div>
              </aside>
            )}
            <article className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-6">
              <header className="flex flex-col gap-2">
                <p className="text-muted-foreground text-sm">
                  {course.title} · {t(item.type)}
                </p>
                <h1
                  className="w-fit text-3xl font-semibold tracking-tight text-balance"
                  {...sharedPagePart("title")}
                >
                  {item.title}
                </h1>
              </header>
              {item.type === "lesson" ? (
                <Lesson
                  course={course}
                  item={item}
                  send={send}
                  busy={busy}
                  reviews={data.reviews}
                />
              ) : (
                <Assessment
                  data={data}
                  item={item}
                  courseId={courseId}
                  send={send}
                  busy={busy}
                />
              )}
            </article>
          </div>
        );
      }}
    </Screen>
  );
};
export default LearnPage;
