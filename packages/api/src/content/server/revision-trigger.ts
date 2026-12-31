import type { z } from "zod";

import type { QueueTaskDefinition } from "../../lib/queue";
import type { ContentId } from "../ids";
import type { ContentRevisionOperation } from "../revisions";

/** Facts from one nonhistorical, shared revision. No snapshots or private text. */
export interface RevisionFacts {
  readonly changedFields: readonly string[];
  readonly contentTypeId: string;
  readonly itemId: ContentId;
  readonly operation: ContentRevisionOperation;
  readonly pluginId: string;
  readonly revisionId: number;
  readonly version: number;
}

/** One opt-in plugin trigger evaluated in the writing transaction. */
export interface RevisionTrigger {
  prepare: (event: RevisionFacts) => {
    payload: unknown;
    task: QueueTaskDefinition;
  } | null;
}

/**
 * Bind a plugin task to committed editorial changes. The queue checks the
 * payload against the registered schema before the record transaction commits.
 * Keep both callbacks pure and let the task recheck access on delivery.
 */
export const onContentRevision = <Schema extends z.ZodType>({
  on,
  payload,
  task,
  when,
}: {
  /** Match one or more base-record operations. */
  on: readonly [ContentRevisionOperation, ...ContentRevisionOperation[]];
  /** Build the task's input from the event facts. */
  payload: (event: RevisionFacts) => z.input<NoInfer<Schema>>;
  /** Registered queue task owned by this content type's plugin. */
  task: QueueTaskDefinition<string, string, Schema>;
  /** Optional synchronous predicate. */
  when?: (event: RevisionFacts) => boolean;
}): RevisionTrigger => ({
  prepare: event => {
    if (!on.includes(event.operation)) return null;
    if (task.pluginId !== event.pluginId) {
      throw new Error("A revision task must belong to the content plugin.");
    }
    if (when && !when(event)) return null;

    return { payload: payload(event), task };
  },
});
