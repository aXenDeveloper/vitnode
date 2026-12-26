import {
  ArrowRightIcon,
  BookmarkSimpleIcon,
  CheckIcon,
  CheckCircleIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { LearnerState } from "@/contracts";

import { Materials } from "@/materials";

import type { Course, Unit } from "./curriculum";
import type { Dispatch } from "./shell";

import { Material } from "./blocks";
import { Practice } from "./practice";
import { blockAnchor } from "./results";
import { courseHref, itemHref } from "./shell";

export const Lesson = ({
  course,
  item,
  send,
  busy,
  reviews,
}: {
  course: Course;
  item: Unit;
  send: Dispatch;
  busy: boolean;
  reviews: LearnerState["reviews"];
}) => {
  const t = useTranslations("@vitnode/course.learn");
  const [saving, setSaving] = useState("");
  const opened = useRef(false);
  const bookmark =
    course.resumeId === item.id ? course.resumeBlockId : undefined;
  const [variants] = useState(
    () =>
      reviews?.filter(review => review.itemId === item.id && review.question) ??
      [],
  );
  const questions = new Map(
    item.practice.map(question => [question.id, question]),
  );
  const answered = new Set(item.answered);
  const remaining = item.blocks.filter(
    block =>
      block.required &&
      block.type === "practice" &&
      !answered.has(block.questionId),
  );
  const items = course.sections.flatMap(section => section.items);
  const next = items
    .slice(items.findIndex(unit => unit.id === item.id) + 1)
    .find(unit => !unit.locked && !unit.done);

  const update = async (blockId?: string) => {
    const target = { courseId: course.id, itemId: item.id };
    setSaving(blockId ?? "complete");
    try {
      await send(
        blockId
          ? { type: "bookmark", ...target, blockId }
          : { type: "complete", ...target },
      );
      if (!blockId) toast.success(t("finished"), { description: item.title });
    } catch {
      toast.error(t("save_error"), { description: t("load_details") });
    } finally {
      setSaving("");
    }
  };
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const target =
      item.blocks.find(
        block => `#${blockAnchor(block.id)}` === window.location.hash,
      )?.id ?? bookmark;
    if (target)
      document
        .getElementById(blockAnchor(target))
        ?.scrollIntoView({ block: "start" });
    const initial = target ?? item.blocks[0]?.id;
    if (!item.done && initial && initial !== bookmark) {
      void send({
        type: "bookmark",
        courseId: course.id,
        itemId: item.id,
        blockId: initial,
      }).catch(() =>
        toast.error(t("save_error"), { description: t("load_details") }),
      );
    }
  }, [bookmark, course.id, item.id, item.blocks, item.done, send, t]);

  return (
    <>
      {item.blocks.map(block => {
        const question = questions.get(block.questionId);
        return (
          <div
            key={block.id}
            id={blockAnchor(block.id)}
            className="flex scroll-mt-24 flex-col gap-2 leading-relaxed"
          >
            {block.type === "practice" && question ? (
              <Practice
                ai={course.ai}
                question={question}
                courseId={course.id}
                itemId={item.id}
                send={send}
                busy={busy}
              />
            ) : (
              <Material block={block} />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {block.type === "practice" && (
                <span className="text-muted-foreground text-sm">
                  {answered.has(block.questionId)
                    ? t("answered")
                    : block.required
                      ? t("required")
                      : t("optional")}
                </span>
              )}
              {!item.done && (
                <Button
                  size="sm"
                  className="ms-auto"
                  variant="ghost"
                  disabled={busy || bookmark === block.id}
                  isLoading={saving === block.id}
                  onClick={() => void update(block.id)}
                >
                  <ActionSwapIcon
                    value={bookmark === block.id ? "saved" : "save"}
                  >
                    {bookmark === block.id ? (
                      <CheckIcon aria-hidden />
                    ) : (
                      <BookmarkSimpleIcon aria-hidden weight="duotone" />
                    )}
                  </ActionSwapIcon>
                  <ActionSwapText
                    value={bookmark === block.id ? "saved" : "save"}
                  >
                    {bookmark === block.id ? t("saved_here") : t("bookmark")}
                  </ActionSwapText>
                </Button>
              )}
            </div>
          </div>
        );
      })}
      {variants.map(
        review =>
          review.question && (
            <Practice
              key={review.skill}
              ai={course.ai}
              review
              question={review.question}
              courseId={course.id}
              itemId={item.id}
              send={send}
              busy={busy}
            />
          ),
      )}
      <Materials courseId={course.id} lessonId={item.id} />
      <footer className="flex flex-wrap items-center justify-between gap-4 border-t pt-5">
        {item.done ? (
          <>
            <span className="text-success flex items-center gap-2 font-medium">
              <CheckCircleIcon weight="duotone" aria-hidden />
              {t("finished")}
            </span>
            <HrefLink
              className={buttonVariants()}
              href={next ? itemHref(course.id, next.id) : courseHref(course.id)}
            >
              <ArrowRightIcon className="rtl:rotate-180" aria-hidden />
              {next ? t("next_item") : t("overview")}
            </HrefLink>
          </>
        ) : (
          <>
            {remaining.length > 0 && (
              <a
                href={`#${blockAnchor(remaining[0].id)}`}
                className="text-muted-foreground text-sm underline-offset-4 hover:underline"
              >
                {t("remaining", { n: remaining.length })}
              </a>
            )}
            <Button
              isLoading={saving === "complete"}
              disabled={busy || remaining.length > 0}
              onClick={() => void update()}
            >
              <CheckIcon aria-hidden />
              {t("finish")}
            </Button>
          </>
        )}
      </footer>
    </>
  );
};
