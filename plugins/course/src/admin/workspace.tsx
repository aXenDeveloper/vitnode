import {
  ArrowSquareOutIcon,
  FloppyDiskIcon,
  PaperPlaneTiltIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useBeforeUnload } from "@vitnode/core/hooks/use-before-unload";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { AdminState, CourseDraft } from "@/contracts";

import { admin, instructor } from "@/client";
import { draftSchema } from "@/contracts";
import { Materials } from "@/materials";
import { validatePublication } from "@/validation";

import type { ReportTab } from "./reports";

import { Choice, Quantity, Text, Toggle, useBuilder } from "./fields";
import { Metadata } from "./metadata";
import { newQuestion } from "./model";

const ReviewQueue = lazy(async () => ({
  default: (await import("./review-queue")).ReviewQueue,
}));
const Team = lazy(async () => ({ default: (await import("./team")).Team }));

const Curriculum = lazy(async () => ({
  default: (await import("./curriculum")).Curriculum,
}));
const Bank = lazy(async () => ({ default: (await import("./bank")).Bank }));
const Preview = lazy(async () => ({
  default: (await import("./preview")).Preview,
}));
const Reports = lazy(async () => ({
  default: (await import("./reports")).Reports,
}));

type Tab = "overview" | "team" | "curriculum" | "bank" | "preview" | ReportTab;
type Course = NonNullable<AdminState["course"]>;

const Overview = ({
  isAdmin,
  draft,
  change,
}: {
  isAdmin: boolean;
  draft: CourseDraft;
  change: (next: CourseDraft) => void;
}) => {
  const t = useBuilder();
  const set = (patch: Partial<CourseDraft>) => change({ ...draft, ...patch });
  const [roleText, editRoles] = useState(() => draft.roleIds.join(", "));
  return (
    <section className="bg-card text-card-foreground @container flex min-w-0 flex-col gap-5 rounded-xl border p-4 sm:p-6">
      <Text
        label={t("title")}
        value={draft.title}
        maxLength={200}
        onChange={title => set({ title })}
      />
      <Text
        label={t("description")}
        value={draft.description}
        multiline
        maxLength={6000}
        onChange={description => set({ description })}
      />
      <Metadata isAdmin={isAdmin} draft={draft} change={change} />
      <div className="grid gap-4 @lg:grid-cols-2">
        <Text
          label={t("language")}
          value={draft.locale}
          maxLength={20}
          onChange={locale => set({ locale })}
        />
        <Text
          label={t("level")}
          value={draft.level}
          maxLength={200}
          onChange={level => set({ level })}
        />
        <Quantity
          label={t("minutes")}
          min={1}
          max={100000}
          value={draft.minutes}
          onChange={minutes => set({ minutes })}
        />
        <Choice
          label={t("visibility")}
          options={(["private", "unlisted", "public"] as const).map(
            v => [v, t(v)] as const,
          )}
          value={draft.visibility}
          onChange={visibility => set({ visibility })}
        />
        <Choice
          label={t("access")}
          options={(["manual", "role", "self"] as const).map(
            v => [v, t(v)] as const,
          )}
          value={draft.access}
          onChange={access => set({ access })}
        />
        {draft.access === "role" && (
          <Text
            label={t("roleIds")}
            value={roleText}
            onChange={input => {
              const text = input.replace(/[^0-9, ]/g, "");
              editRoles(text);
              set({
                roleIds: [
                  ...new Set(text.split(/[, ]+/).filter(Boolean).map(Number)),
                ],
              });
            }}
          />
        )}
      </div>
      <div className="flex flex-col gap-1 border-t pt-3">
        <Toggle
          label={t("sequential")}
          value={draft.sequential}
          onChange={sequential => set({ sequential })}
        />
        <Toggle label={t("ai")} value={draft.ai} onChange={ai => set({ ai })} />
      </div>
    </section>
  );
};

const Workspace = ({
  instructorId,
  startGrading,
  initial,
  permissions,
  open,
}: {
  instructorId?: number;
  startGrading?: boolean;
  initial: Course;
  permissions: string[];
  open: (id: number) => Promise<void>;
}) => {
  const t = useBuilder();
  const locale = useLocale();
  const teaching = useTranslations("@vitnode/course.instructors");
  const label = (tab: Tab) => (tab === "team" ? teaching("team") : t(tab));
  const request = instructorId ? instructor : admin;
  const scope = instructorId
    ? ["@vitnode/course", "instructor", instructorId]
    : ["@vitnode/course", "admin"];
  const queryClient = useQueryClient();
  const [course, setCourse] = useState(initial);
  const [draft, change] = useState(course.draft);
  const [tab, setTab] = useState<Tab>(
    startGrading && permissions.includes("grade") && initial.version
      ? "grading"
      : "overview",
  );
  const [selected, select] = useState("");
  const [issues, showIssues] = useState<string[]>([]);
  const dirty = draft !== course.draft;
  const save = useMutation({
    mutationFn: async (publish: boolean) => {
      const result = await request({
        type: "save",
        courseId: course.id || undefined,
        revision: course.revision,
        draft,
        publish,
      });
      if (!result.course) throw new Error("Missing saved course");
      return result.course;
    },
    onSuccess: async (next, publish) => {
      setCourse(next);
      change(next.draft);
      // The response already contains the new editor state. Only publications affect learners.
      await queryClient.invalidateQueries({
        queryKey: publish ? ["@vitnode/course"] : scope,
        refetchType: "none",
      });
      if (course.id) {
        queryClient.setQueryData<AdminState>(
          [...scope, next.id, locale],
          previous => (previous ? { ...previous, course: next } : undefined),
        );
      }
      toast.success(t(publish ? "published" : "saved"), {
        description: next.draft.title,
      });
      if (!course.id) await open(next.id);
    },
    onError: error =>
      toast.error(t("error"), {
        description: t(error.cause === 409 ? "conflict" : "errorDesc"),
      }),
  });
  const blocker = useBlocker({
    enableBeforeUnload: false,
    shouldBlockFn: () => dirty && !save.isPending,
    withResolver: true,
  });
  useBeforeUnload(dirty, t("leaveDesc"));
  const [confirm, publishDialog] = useState(false);
  const check = (publish: boolean) => {
    const problems = publish ? validatePublication(draft, locale) : [];
    const parsed = draftSchema.safeParse(draft);
    if (!parsed.success || !draft.title.trim()) {
      problems.unshift(t("draftInvalid"));
      if (!parsed.success)
        problems.push(
          ...parsed.error.issues.map(issue => issue.path.join(" / ")),
        );
    }
    showIssues([...new Set(problems)]);
    if (problems.length) return;
    if (publish) publishDialog(true);
    else save.mutate(false);
  };
  const tabs: Tab[] = ["overview", "curriculum", "bank", "preview"];
  if (course.id && permissions.includes("team")) tabs.push("team");
  if (course.version) {
    if (permissions.includes("enroll")) tabs.push("participants");
    if (permissions.includes("grade")) tabs.push("grading");
    if (permissions.includes("reports")) tabs.push("reports");
  }
  return (
    <>
      <ConfirmActionAlertDialog
        open={blocker.status === "blocked"}
        onOpenChange={visible => {
          if (!visible) blocker.reset?.();
        }}
        title={t("leaveTitle")}
        description={t("leaveDesc")}
        textSubmit={t("leave")}
        onSubmit={() => blocker.proceed?.()}
      />
      <ConfirmActionAlertDialog
        open={confirm}
        onOpenChange={publishDialog}
        title={t("publishTitle", { title: draft.title })}
        description={t("publishDesc")}
        textSubmit={t("publish")}
        submitVariant="default"
        onSubmit={() => {
          publishDialog(false);
          save.mutate(true);
        }}
      />
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-balance wrap-anywhere">
            {draft.title || t("new")}
          </h1>
          <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-sm">
            {course.version ? (
              <HrefLink
                href={`/courses/${course.id}`}
                className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
              >
                <ArrowSquareOutIcon aria-hidden weight="duotone" />
                {t("view")} · v{course.version}
              </HrefLink>
            ) : (
              t("draft")
            )}
            {dirty && <span>{t("unsaved")}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            isLoading={save.isPending && !save.variables}
            onClick={() => check(false)}
          >
            <FloppyDiskIcon aria-hidden weight="duotone" />
            {t("save")}
          </Button>
          {permissions.includes("publish") && (
            <Button
              type="button"
              disabled={save.isPending}
              isLoading={save.isPending && save.variables}
              onClick={() => check(true)}
            >
              <PaperPlaneTiltIcon aria-hidden weight="duotone" />
              {t("publish")}
            </Button>
          )}
        </div>
      </header>
      {issues.length > 0 && (
        <Alert variant="warning">
          <div className="flex min-w-0 flex-col gap-2 wrap-anywhere">
            <strong>{t("invalid")}</strong>
            <ul className="list-disc ps-4">
              {issues.map(problem => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        </Alert>
      )}
      <div className="sm:hidden">
        <Choice<Tab>
          label={t("edit")}
          value={tab}
          onChange={setTab}
          options={tabs.map(name => [name, label(name)] as const)}
        />
      </div>
      <div
        className="hidden flex-wrap gap-1 border-b pb-2 sm:flex"
        role="group"
        aria-label={t("edit")}
      >
        {tabs.map(name => (
          <button
            type="button"
            key={name}
            aria-pressed={tab === name}
            className="text-muted-foreground hover:bg-muted aria-pressed:bg-muted aria-pressed:text-foreground min-h-11 cursor-pointer rounded-lg px-3 text-sm font-medium transition-colors"
            onClick={() => setTab(name)}
          >
            {label(name)}
          </button>
        ))}
      </div>
      <div className="min-w-0" inert={save.isPending}>
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          {tab === "overview" ? (
            <div className="flex flex-col gap-5">
              <Overview draft={draft} change={change} isAdmin={!instructorId} />
              {course.version > 0 && (
                <Materials
                  courseId={course.id}
                  mode={instructorId ? "instructor" : "admin"}
                />
              )}
              {!instructorId &&
                course.id > 0 &&
                permissions.includes("manage") && (
                  <ReviewQueue courseId={course.id} />
                )}
            </div>
          ) : tab === "team" ? (
            <Team instructorId={instructorId} courseId={course.id} />
          ) : tab === "curriculum" ? (
            <Curriculum
              value={draft}
              change={change}
              create={() => {
                const question = newQuestion();
                change({ ...draft, questions: [...draft.questions, question] });
                select(question.id);
                setTab("bank");
              }}
            />
          ) : tab === "bank" ? (
            <Bank
              value={draft}
              change={change}
              selected={selected}
              select={select}
            />
          ) : tab === "preview" ? (
            <Preview draft={draft} />
          ) : (
            <Reports
              instructorId={instructorId}
              tab={tab}
              course={course}
              permissions={permissions}
              key={tab}
            />
          )}
        </Suspense>
      </div>
    </>
  );
};
export default Workspace;
