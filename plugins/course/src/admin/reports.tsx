import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  DownloadSimpleIcon,
  FunnelIcon,
  UserMinusIcon,
  UserPlusIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useFormatter } from "use-intl";

import type {
  AdminAction,
  AdminState,
  History,
  Result,
  Student,
} from "@/contracts";

import { admin, instructor } from "@/client";

import { Choice, Quantity, Text, useBuilder } from "./fields";
import { scores, skillSummary } from "./report";

const Grade = ({
  result,
  attempt,
  courseId,
  userId,
  run,
  busy,
}: {
  result: Result;
  attempt: History;
  courseId: number;
  userId: number;
  run: (action: AdminAction) => void;
  busy: boolean;
}) => {
  const t = useBuilder();
  const [points, setPoints] = useState(0);
  const [feedback, setFeedback] = useState("");
  return (
    <section className="flex flex-col gap-3 rounded-xl border p-4">
      <h4 className="font-semibold">
        {attempt.title} · #{userId}
      </h4>
      <p className="leading-relaxed">{result.prompt}</p>
      <blockquote className="bg-muted text-foreground rounded-lg p-3 whitespace-pre-wrap">
        {result.answer.join(", ")}
      </blockquote>
      {result.explanation && (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("rubric")} · {result.explanation}
        </p>
      )}
      <Quantity
        label={`${t("points")} / ${result.max}`}
        max={result.max}
        value={points}
        onChange={setPoints}
      />
      <Text
        label={t("feedback")}
        multiline
        maxLength={6000}
        value={feedback}
        onChange={setFeedback}
      />
      <Button
        className="self-start"
        isLoading={busy}
        disabled={
          !feedback.trim() ||
          points < 0 ||
          points > result.max ||
          !Number.isInteger(points)
        }
        onClick={() =>
          run({
            type: "grade",
            courseId,
            attemptId: attempt.id,
            revision: attempt.revision,
            questionId: result.questionId,
            points,
            feedback,
          })
        }
      >
        <CheckIcon aria-hidden />
        {t("saveGrade")}
      </Button>
    </section>
  );
};

const Learner = ({
  student,
  allowHistory,
  remove,
}: {
  student: Student;
  allowHistory: boolean;
  remove?: () => void;
}) => {
  const t = useBuilder();
  const format = useFormatter();
  const score = scores(student);
  return (
    <article className="bg-card text-card-foreground flex min-w-0 flex-col gap-3 rounded-xl border p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {student.name} · #{student.userId}
        </h3>
        <span className="text-muted-foreground text-sm">
          {t("version")} {student.version}
        </span>
      </header>
      <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <span>
          {t("progress")} {student.progress}%
        </span>
        <span>
          {t("lastActive")} ·{" "}
          {format.dateTime(new Date(student.lastActive), {
            dateStyle: "medium",
          })}
        </span>
        {student.extraSeconds > 0 && <span>+{student.extraSeconds} s</span>}
        {allowHistory && (
          <span>
            {t("history")} · {student.history.length}
          </span>
        )}
        {score && allowHistory && (
          <>
            <span>
              {t("recent")} · {score.recent}%
            </span>
            <span>
              {t("best")} · {score.best}%
            </span>
          </>
        )}
        {student.revoked && <span>{t("revoked")}</span>}
      </div>
      {allowHistory &&
        (student.history.length ? (
          student.history.map(attempt => (
            <details className="rounded-lg border p-3 text-sm" key={attempt.id}>
              <summary className="cursor-pointer font-medium">
                {attempt.title} ·{" "}
                {attempt.passed === null
                  ? t("pending")
                  : `${attempt.score}/${attempt.max}`}{" "}
                ·{" "}
                {format.dateTime(new Date(attempt.finishedAt), {
                  dateStyle: "medium",
                  timeStyle: "medium",
                })}
              </summary>
              <ol className="flex flex-col divide-y">
                {attempt.results.map(row => (
                  <li className="flex flex-col gap-2 py-3" key={row.questionId}>
                    <strong>{row.prompt}</strong>
                    <span>{row.answer.join(", ") || "—"}</span>
                    <span className="text-muted-foreground">
                      {row.skill} ·{" "}
                      {t(row.status === "correct" ? "right" : row.status)} ·{" "}
                      {row.points ?? "—"}/{row.max}{" "}
                      {row.seconds !== undefined && ` · ${row.seconds} s`}
                    </span>
                    {row.feedback && <p>{row.feedback}</p>}
                  </li>
                ))}
              </ol>
            </details>
          ))
        ) : (
          <p className="text-muted-foreground text-sm">{t("notStarted")}</p>
        ))}
      {remove && !student.revoked && (
        <ConfirmActionAlertDialog
          title={t("revokeTitle", { name: student.name })}
          description={t("revokeDesc")}
          textSubmit={t("revoke")}
          onSubmit={({ onClose }) => {
            onClose();
            remove();
          }}
        >
          <Button className="self-start" variant="destructive">
            <UserMinusIcon aria-hidden weight="duotone" />
            {t("revoke")}
          </Button>
        </ConfirmActionAlertDialog>
      )}
    </article>
  );
};

interface Filters {
  version: string;
  from: string;
  to: string;
}
export type ReportTab = "participants" | "reports" | "grading";

export const Reports = ({
  instructorId,
  course,
  permissions,
  tab,
}: {
  instructorId?: number;
  course:
    | NonNullable<AdminState["course"]>
    | NonNullable<AdminState["grading"]>;
  permissions: string[];
  tab: ReportTab;
}) => {
  const t = useBuilder();
  const queryClient = useQueryClient();
  const request = instructorId ? instructor : admin;
  const allowed = new Set(permissions);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Filters>({
    version: "",
    from: "",
    to: "",
  });
  const [applied, apply] = useState(filters);
  const [userId, setUserId] = useState(0);
  const [extraSeconds, setExtra] = useState(0);
  const baseKey = [
    "@vitnode/course",
    "report",
    instructorId ?? "admin",
    course.id,
  ];
  const action: Extract<AdminAction, { type: "report" }> = {
    type: "report",
    courseId: course.id,
    page,
    version: Number(applied.version) || undefined,
    from: applied.from || undefined,
    to: applied.to || undefined,
    csv: false,
  };
  const query = useQuery({
    queryKey: [...baseKey, action],
    queryFn: async () => request(action),
    retry: false,
    gcTime: 0,
  });
  const update = useMutation({
    mutationFn: request,
    onSuccess: async (_, mutation) => {
      await queryClient.invalidateQueries({ queryKey: baseKey });
      toast.success(
        t(
          mutation.type === "grant"
            ? "grantDone"
            : mutation.type === "grade"
              ? "gradeDone"
              : "revokeDone",
        ),
        { description: "draft" in course ? course.draft.title : course.title },
      );
    },
    onError: error =>
      toast.error(t("error"), {
        description: t(error.cause === 409 ? "conflict" : "errorDesc"),
      }),
  });
  // An export is a fresh read. Keep the CSV out of the query and mutation caches.
  const [exporting, startExport] = useTransition();
  const downloadCsv = async () => {
    try {
      const result = await request({ ...action, page: 1, csv: true });
      if (result.csv === undefined) throw new Error("Missing CSV");
      const link = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([result.csv], { type: "text/csv;charset=utf-8" }),
      );
      link.href = url;
      link.download = `course-${course.id}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error(t("exportError"), { description: t("errorDesc") });
    }
  };
  const students = query.data?.students ?? [];
  const questions = students.flatMap(student =>
    student.history.flatMap(attempt =>
      attempt.results
        .filter(row => row.status === "pending")
        .map(result => ({ attempt, result, userId: student.userId })),
    ),
  );
  return (
    <div className="@container flex min-w-0 flex-col gap-5 wrap-anywhere">
      {tab === "participants" && allowed.has("enroll") && (
        <section className="grid items-end gap-3 rounded-xl border p-4 @xl:grid-cols-2">
          <Quantity
            label={t("userId")}
            value={userId}
            onChange={setUserId}
            min={1}
          />
          <Quantity
            label={t("extra")}
            value={extraSeconds}
            onChange={setExtra}
            max={86400}
          />
          <Button
            className="justify-self-start"
            isLoading={update.isPending}
            disabled={
              !Number.isInteger(userId) ||
              userId <= 0 ||
              extraSeconds < 0 ||
              extraSeconds > 86400
            }
            onClick={() =>
              update.mutate({
                type: "grant",
                courseId: course.id,
                userId,
                extraSeconds,
              })
            }
          >
            <UserPlusIcon aria-hidden weight="duotone" />
            {t("grant")}
          </Button>
        </section>
      )}
      <div className="grid min-w-0 items-end gap-3 @xl:grid-cols-3">
        <Choice
          label={t("version")}
          value={filters.version}
          onChange={version => setFilters({ ...filters, version })}
          options={[
            ["", t("allVersions")],
            ...Array.from(
              { length: course.version },
              (_, i) => [String(i + 1), String(i + 1)] as const,
            ),
          ]}
        />
        {(["from", "to"] as const).map(key => (
          <label
            key={key}
            className="flex min-w-0 flex-col gap-2 text-sm font-medium"
          >
            {t(key)}
            <Input
              type="date"
              value={filters[key]}
              onChange={event =>
                setFilters({ ...filters, [key]: event.target.value })
              }
            />
          </label>
        ))}
        <Button
          variant="outline"
          disabled={!!filters.to && filters.to < filters.from}
          onClick={() => {
            apply(filters);
            setPage(1);
          }}
        >
          <FunnelIcon aria-hidden weight="duotone" />
          {t("filter")}
        </Button>
        {tab === "reports" && allowed.has("export") && (
          <Button
            variant="outline"
            isLoading={exporting}
            disabled={filters !== applied}
            onClick={() => startExport(downloadCsv)}
          >
            <DownloadSimpleIcon aria-hidden />
            {t("csv")}
          </Button>
        )}
      </div>
      {query.isError && (
        <Alert variant="warning">
          {t("loadError")}
          {query.error.cause !== 403 && (
            <Button
              variant="ghost"
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <ArrowClockwiseIcon aria-hidden />
              {t("retry")}
            </Button>
          )}
        </Alert>
      )}
      {query.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        query.data && (
          <>
            {tab === "reports" && students.length > 0 && (
              <div className="flex flex-col gap-3">
                <h3 className="text-lg font-semibold">{t("skillReport")}</h3>
                <p className="text-muted-foreground text-sm">{t("sample")}</p>
                {skillSummary(students).map(([skill, { correct, count }]) => (
                  <div key={skill} className="grid gap-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span>{skill}</span>
                      <span>
                        {correct}/{count}
                      </span>
                    </div>
                    <progress
                      aria-label={skill}
                      value={correct}
                      max={count}
                      className="accent-primary h-2 w-full"
                    />
                  </div>
                ))}
              </div>
            )}
            {tab === "grading" ? (
              questions.length ? (
                questions.map(({ attempt, result, userId }) => (
                  <Grade
                    key={`${attempt.id}:${result.questionId}`}
                    attempt={attempt}
                    result={result}
                    userId={userId}
                    courseId={course.id}
                    run={update.mutate}
                    busy={update.isPending}
                  />
                ))
              ) : (
                <p>{t("emptyGrades")}</p>
              )
            ) : students.length ? (
              students.map(student => (
                <Learner
                  key={student.userId}
                  student={student}
                  allowHistory={tab === "reports"}
                  remove={
                    tab === "participants" &&
                    allowed.has("enroll") &&
                    !update.isPending
                      ? () =>
                          update.mutate({
                            type: "revoke",
                            courseId: course.id,
                            userId: student.userId,
                          })
                      : undefined
                  }
                />
              ))
            ) : (
              <p>{t("emptyReport")}</p>
            )}
            <nav
              className="flex flex-wrap items-center justify-between gap-3"
              aria-label={t("page")}
            >
              <Button
                type="button"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                <ArrowLeftIcon aria-hidden />
                {t("previous")}
              </Button>
              <span className="text-sm">
                {t("page")} {page}
              </span>
              <Button
                type="button"
                variant="outline"
                disabled={25 * page >= (query.data.total ?? 0)}
                onClick={() => setPage(page + 1)}
              >
                <ArrowRightIcon aria-hidden />
                {t("next")}
              </Button>
            </nav>
          </>
        )
      )}
    </div>
  );
};
