import {
  BookOpenIcon,
  CheckCircleIcon,
  LockSimpleIcon,
  TimerIcon,
} from "@phosphor-icons/react/ssr";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@vitnode/core/components/ui/progress";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { useTranslations } from "use-intl";

import type { LearnerState } from "@/contracts";

import { itemHref } from "./shell";

export type Course = NonNullable<LearnerState["course"]>;
export type Unit = NonNullable<LearnerState["item"]>;

export const Curriculum = ({
  course,
  current,
}: {
  course: Course;
  current?: string;
}) => {
  const t = useTranslations("@vitnode/course.learn");
  const all = course.sections.flatMap(section => section.items);
  const required = all.some(item => item.required)
    ? all.filter(item => item.required)
    : all;
  return (
    <nav className="flex flex-col gap-5" aria-label={t("program")}>
      {course.enrolled && (
        <Progress value={course.progress}>
          <ProgressLabel>
            {t("completed", {
              n: required.filter(item => item.done).length,
              total: required.length,
            })}
          </ProgressLabel>
          <ProgressValue />
        </Progress>
      )}
      {course.sections.map(section => (
        <section className="flex flex-col gap-2" key={section.id}>
          <h3 className="text-muted-foreground text-sm font-medium">
            {section.title}
          </h3>
          <ol className="bg-card text-card-foreground divide-y overflow-hidden rounded-xl border">
            {section.items.map(item => {
              const Icon = item.done
                ? CheckCircleIcon
                : item.locked
                  ? LockSimpleIcon
                  : item.type === "lesson"
                    ? BookOpenIcon
                    : TimerIcon;
              const path = itemHref(course.id, item.id);
              const title = (
                <>
                  <Icon
                    aria-hidden
                    weight="duotone"
                    className={
                      item.done
                        ? "text-success size-5 shrink-0"
                        : "text-muted-foreground size-5 shrink-0"
                    }
                  />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span
                      className={
                        current === item.id
                          ? "text-primary w-fit font-semibold"
                          : "w-fit font-medium"
                      }
                      {...sharedItemPart(path, "title")}
                    >
                      {item.title}
                    </span>
                    <span className="text-muted-foreground text-sm">
                      {t(item.type)} ·{" "}
                      {item.done
                        ? t("done")
                        : item.locked
                          ? t("locked")
                          : item.required
                            ? t("required")
                            : t("optional")}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={item.id}>
                  {course.enrolled && !item.locked ? (
                    <HrefLink
                      className="hover:bg-muted aria-[current=page]:bg-primary/10 flex items-center gap-3 p-4 text-sm"
                      href={path}
                      aria-current={current === item.id ? "page" : undefined}
                    >
                      {title}
                    </HrefLink>
                  ) : (
                    <div className="flex items-center gap-3 p-4 text-sm">
                      {title}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </nav>
  );
};
