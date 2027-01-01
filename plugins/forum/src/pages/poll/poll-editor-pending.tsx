import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { cn } from "cn";

import {
  draftQuestions,
  hasChangedSettings,
  type PollDraft,
} from "./poll-draft";

/** The editor's shape for this draft, until the sortable editor is ready. */
export const PollEditorPending = ({ draft }: { draft: PollDraft }) => {
  const questions = draftQuestions(draft);

  return (
    <div aria-busy className="flex flex-col gap-4">
      <div>
        {questions.map((question, index) => (
          <div
            className={cn(
              "flex flex-col",
              index > 0 && "border-t pt-2",
              questions.length > 1 && "pb-2",
            )}
            key={question.key ?? "first"}
          >
            <div className="flex min-h-10 items-center pointer-coarse:min-h-11">
              <Skeleton className="h-5 w-20" />
            </div>
            <Skeleton className="mt-1 h-11 w-full rounded-lg" />
            <div className="flex flex-col gap-2 py-2">
              {question.options.map(option => (
                <Skeleton
                  className="h-11.5 w-full rounded-lg"
                  key={option.key}
                />
              ))}
            </div>
            <div className="flex min-h-11 items-center justify-between">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-5 w-16" />
            </div>
          </div>
        ))}
      </div>
      <div className="flex h-10 items-center justify-between pointer-coarse:h-11">
        {draft.ranked ? null : <Skeleton className="h-full w-36" />}
        <Skeleton className="ms-auto h-5 w-20" />
      </div>
      {hasChangedSettings(draft) ? (
        <div className="flex h-5.75 items-center">
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
      ) : null}
    </div>
  );
};
