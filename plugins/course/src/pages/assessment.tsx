import {
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  CheckIcon,
  FlagIcon,
  PlayIcon,
  TimerIcon,
} from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslations } from "use-intl";

import type { Active, LearnerState } from "@/contracts";

import type { Unit } from "./curriculum";
import type { Dispatch } from "./shell";

import { Answer } from "./blocks";
import { Results, ReviewLinks } from "./results";

interface PlayerProps {
  courseId: number;
  item: Unit;
  send: Dispatch;
  busy: boolean;
  data: LearnerState;
}

const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

// The clock is a display only. Rebase against each response and ask the server
// to resolve expiry, including after the browser suspended this tab.
const useCountdown = (active: Active, { now, localDeadline }: LearnerState) => {
  const duration = active.deadline
    ? Date.parse(active.deadline) - Date.parse(now)
    : 0;
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.ceil(duration / 1000)),
  );
  useEffect(() => {
    if (active.waiting) return;
    const end = localDeadline ?? performance.now() + duration;
    const tick = () =>
      setSeconds(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active.waiting, duration, now, localDeadline]);
  return seconds;
};

const Player = ({
  courseId,
  item,
  send,
  busy,
  data,
  active,
}: PlayerProps & { active: Active }) => {
  const t = useTranslations("@vitnode/course.learn");
  const exam = item.type === "exam";
  const [selected, select] = useState(() =>
    Math.max(
      0,
      active.questions.findIndex(
        question => !active.answers[question.id]?.length,
      ),
    ),
  );
  const [flags, setFlags] = useState(() => new Set<number>());
  const flagged = flags.has(selected);
  const flagLabel = flagged ? "flagged" : "flag";
  const question = active.questions[selected];
  const saved = active.answers[question.id] ?? [];
  const [draft, setDraft] = useState<string[]>();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const seconds = useCountdown(active, data);
  const expired = seconds === 0 && !active.waiting;
  const dirty = draft !== undefined && !same(draft, saved);
  const target = { courseId, itemId: item.id };
  const write = { ...target, attemptId: active.id, revision: active.revision };

  const sync = async () => {
    setError("");
    try {
      const latest = await send({ ...target, type: "view" });
      if (latest.active?.revision !== active.revision) {
        const confirmed = latest.active?.answers[question.id] ?? [];
        setDraft(undefined);
        if (dirty && !same(confirmed, draft)) setError(t("changed"));
      }
    } catch {
      setError(t("save_error"));
    }
  };
  const submit = async (action: "save" | "lock" | "next" | "submit") => {
    const value = draft ?? saved;
    setError("");
    if (action !== "save") setSubmitting(true);
    try {
      const result = await send(
        action === "next" || action === "submit"
          ? { ...write, type: action }
          : {
              ...write,
              type: "save",
              lock: action === "lock",
              questionId: question.id,
              answer: value,
            },
      );
      if (!result.active) return;
      if (
        action === "submit" ||
        (action === "next" && result.active.waiting) ||
        (action === "lock" && !result.active.waiting) ||
        (action === "save" &&
          !same(result.active.answers[question.id] ?? [], value))
      ) {
        setDraft(undefined);
        setError(t("changed"));
      }
    } catch {
      setError(t("save_error"));
    } finally {
      setSubmitting(false);
    }
  };
  const refresh = useEffectEvent(() => {
    if (!busy) void sync();
  });
  // Reserve part of the shared 60 writes/minute for submitting, locking and syncing.
  // Leave the first selection responsive, then coalesce edits into the latest draft.
  const nextSave = useRef(0);
  const lastSecond = seconds === 1;
  const save = useEffectEvent(() => {
    nextSave.current = performance.now() + 1500;
    void submit("save");
  });
  useEffect(() => {
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, []);
  useEffect(() => {
    if (busy || error || active.waiting) return;
    if (expired) {
      const id = window.setTimeout(refresh, 0);
      return () => window.clearTimeout(id);
    }
    if (!dirty) return;
    const typing = ["number", "open", "gaps", "formula"].includes(
      question.type,
    );
    // Keep a short debounce in the last second so the throttle cannot run out the clock.
    const delay = lastSecond
      ? 120
      : Math.max(typing ? 280 : 0, nextSave.current - performance.now());
    const id = window.setTimeout(save, delay);
    return () => window.clearTimeout(id);
  }, [
    busy,
    error,
    active.waiting,
    expired,
    dirty,
    draft,
    question.type,
    lastSecond,
  ]);

  const number = exam ? selected + 1 : active.index + 1;
  const answered = Object.values(active.answers).filter(a =>
    a.some(value => value.trim()),
  ).length;
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {t("question", { n: number, total: item.count })}
        </h2>
        {!active.waiting && (
          <div className={seconds <= 10 ? "text-warn" : "text-foreground"}>
            <span
              className="flex items-center gap-2 font-semibold tabular-nums"
              role="timer"
              aria-label={t("time_left")}
            >
              <TimerIcon aria-hidden weight="duotone" className="size-5" />
              <SlidingNumber value={Math.floor(seconds / 60)} />
              <span>:</span>
              <span>{String(seconds % 60).padStart(2, "0")}</span>
            </span>
            <span role="status" className="sr-only">
              {expired ? t("expired") : seconds <= 10 ? t("almost") : null}
            </span>
          </div>
        )}
      </div>
      {active.waiting ? (
        <>
          <Alert variant="info">{t("locked_answer")}</Alert>
          <Button
            disabled={busy}
            className="w-fit"
            isLoading={submitting}
            onClick={() => void submit("next")}
          >
            <ArrowRightIcon className="rtl:rotate-180" aria-hidden />
            {t("next_question")}
          </Button>
        </>
      ) : (
        <>
          {exam && (
            <nav aria-label={t("questions")} className="flex flex-wrap gap-2">
              {active.questions.map((q, i) => (
                <Button
                  key={q.id}
                  className="min-w-11"
                  aria-current={selected === i ? "step" : undefined}
                  variant={
                    selected === i
                      ? "default"
                      : active.answers[q.id]?.length
                        ? "success"
                        : "outline"
                  }
                  disabled={dirty || busy || expired}
                  onClick={() => {
                    setDraft(undefined);
                    select(i);
                    setError("");
                  }}
                >
                  {flags.has(i) && (
                    <FlagIcon aria-label={t("flagged")} weight="duotone" />
                  )}
                  {i + 1}
                </Button>
              ))}
            </nav>
          )}
          <Answer
            question={question}
            value={draft ?? saved}
            disabled={expired || submitting}
            onChange={value => {
              setDraft(value);
              setError("");
            }}
          />
          <p className="text-muted-foreground text-sm" role="status">
            {expired
              ? t("expired")
              : dirty
                ? t("unsaved")
                : saved.length
                  ? t("saved")
                  : t("automatic")}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {exam ? (
              <>
                <Button
                  variant="outline"
                  aria-pressed={flagged}
                  onClick={() =>
                    setFlags(prev => {
                      const next = new Set(prev);
                      if (next.has(selected)) next.delete(selected);
                      else next.add(selected);
                      return next;
                    })
                  }
                >
                  <ActionSwapIcon value={flagLabel}>
                    <FlagIcon weight="duotone" aria-hidden />
                  </ActionSwapIcon>
                  <ActionSwapText value={flagLabel}>
                    {t(flagLabel)}
                  </ActionSwapText>
                </Button>
                {selected < item.count - 1 && (
                  <Button
                    disabled={busy || dirty || expired}
                    onClick={() => {
                      setDraft(undefined);
                      select(selected + 1);
                      setError("");
                    }}
                  >
                    <ArrowRightIcon className="rtl:rotate-180" aria-hidden />
                    {t("next_question")}
                  </Button>
                )}
                <ConfirmActionAlertDialog
                  title={t("confirm_exam")}
                  description={t("exam_answers", {
                    n: answered,
                    total: item.count,
                  })}
                  submitVariant="default"
                  textSubmit={t("submit_exam")}
                  onSubmit={async ({ onClose }) => {
                    await submit("submit");
                    onClose();
                  }}
                >
                  <Button disabled={busy || dirty || expired} variant="outline">
                    <CheckIcon aria-hidden />
                    {t("submit_exam")}
                  </Button>
                </ConfirmActionAlertDialog>
              </>
            ) : (
              <Button
                disabled={busy || expired}
                isLoading={submitting}
                onClick={() => void submit("lock")}
              >
                <CheckIcon aria-hidden />
                {(draft ?? saved).length ? t("lock") : t("skip")}
              </Button>
            )}
          </div>
        </>
      )}
      {error && (
        <Alert variant="warning">
          {error}
          <Button
            className="w-fit"
            variant="outline"
            disabled={busy}
            onClick={() => void sync()}
          >
            <ArrowsClockwiseIcon aria-hidden weight="duotone" />
            {t("sync")}
          </Button>
        </Alert>
      )}
    </section>
  );
};

export const Assessment = (props: PlayerProps) => {
  const { courseId, item, send, busy, data } = props;
  const t = useTranslations("@vitnode/course.learn");
  const requestId = useRef("");
  const [error, setError] = useState(false);
  const attempts =
    data.history?.filter(entry => entry.itemId === item.id) ?? [];
  const start = async () => {
    setError(false);
    requestId.current ||= crypto.randomUUID();
    try {
      await send({
        type: "start",
        courseId,
        itemId: item.id,
        requestId: requestId.current,
      });
      requestId.current = "";
    } catch {
      setError(true);
    }
  };
  if (data.active)
    return (
      <Player
        {...props}
        key={`${data.active.id}-${data.active.index}`}
        active={data.active}
      />
    );
  const count = data.attemptSummary?.count ?? attempts.length;
  const best =
    data.attemptSummary?.best ??
    attempts
      .filter(row => row.passed !== null)
      .reduce((max, row) => Math.max(max, row.score), 0);
  return (
    <>
      {attempts.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold">{t("last")}</h2>
          <p className="text-3xl font-semibold">
            {attempts[0].score}/{attempts[0].max}
          </p>
          <p className="text-muted-foreground text-sm">
            {attempts[0].passed === null
              ? t("pending")
              : t("best", { n: best, total: item.points })}
          </p>
        </div>
      )}
      <ReviewLinks reviews={data.reviews} courseId={courseId} />
      <section className="bg-card text-card-foreground flex flex-col gap-3 rounded-xl border p-5 leading-relaxed">
        <h2 className="text-lg font-medium">{t("rules")}</h2>
        <p>
          {t("threshold", {
            n: item.count,
            percentage: item.pass,
            min: Math.ceil((item.pass * item.points) / 100),
            max: item.points,
          })}
        </p>
        <p>
          {item.type === "exam"
            ? t("exam_rules", { n: item.seconds })
            : t("training_rules", { times: item.times.join(", ") })}
        </p>
        <p className="text-muted-foreground text-sm">
          {item.maxAttempts
            ? t("attempts", { n: count, max: item.maxAttempts })
            : t("unlimited")}
        </p>
        {(!item.maxAttempts || count < item.maxAttempts) && (
          <Button
            disabled={busy}
            isLoading={busy}
            className="w-fit"
            onClick={() => void start()}
          >
            <PlayIcon weight="duotone" aria-hidden />
            {count ? t("repeat") : t("start")}
          </Button>
        )}
        {error && <Alert variant="warning">{t("start_error")}</Alert>}
      </section>
      <Results attempts={attempts} expanded />
    </>
  );
};
