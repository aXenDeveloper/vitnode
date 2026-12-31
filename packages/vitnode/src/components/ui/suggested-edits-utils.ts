/** One proposed change in the text. Rendered as text, never as HTML. */
export interface SuggestedEdit {
  id: string;
  /** Text the edit adds. */
  insert?: string;
  /** Why it was suggested, shown while the edit is in focus. */
  reason?: string;
  /** Text the edit takes out. */
  remove?: string;
}

/** The passage in order: plain strings stay, edits are reviewed. */
export type SuggestedEditsContent = readonly (string | SuggestedEdit)[];

export type EditDecision = "accepted" | "rejected";

/** Decisions by edit id. An edit without one is waiting for review. */
export type EditDecisions = Readonly<Record<string, EditDecision | undefined>>;

/** The passage as it reads now. Edits without a decision keep the original text. */
export const suggestedEditsText = (
  content: SuggestedEditsContent,
  decisions: EditDecisions,
) =>
  content
    .map(part =>
      typeof part === "string"
        ? part
        : ((decisions[part.id] === "accepted" ? part.insert : part.remove) ??
          ""),
    )
    .join("");

// Two long rewrites share too little to compare word by word. Past this many
// comparisons the whole changed middle is one edit.
const MAX_COMPARISONS = 1_000_000;

/** Words and the whitespace between them. */
const tokenize = (text: string): string[] => [
  ...(text.match(/\s+|\S+/gu) ?? []),
];
const wordCount = (tokens: readonly string[]) =>
  tokens.filter(token => token.trim()).length;

interface Run {
  insert: string[];
  keep: string[];
  remove: string[];
}

/** Longest common words of both sides, as runs of a change followed by kept text. */
const compareWords = (before: readonly string[], after: readonly string[]) => {
  const width = after.length + 1;
  const common = new Uint16Array((before.length + 1) * width);
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      common[i * width + j] =
        before[i] === after[j]
          ? common[(i + 1) * width + j + 1] + 1
          : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
    }
  }

  const runs: Run[] = [{ insert: [], keep: [], remove: [] }];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    const run = runs[runs.length - 1];
    if (i < before.length && j < after.length && before[i] === after[j]) {
      run.keep.push(before[i]);
      i++;
      j++;
      continue;
    }
    const changed =
      run.keep.length > 0 ? { insert: [], keep: [], remove: [] } : run;
    if (changed !== run) runs.push(changed);
    if (
      j >= after.length ||
      (i < before.length &&
        common[(i + 1) * width + j] >= common[i * width + j + 1])
    ) {
      changed.remove.push(before[i++]);
    } else {
      changed.insert.push(after[j++]);
    }
  }

  return runs;
};

/**
 * Turns two versions of a passage into content for `SuggestedEdits`. Changed
 * words next to each other become one edit.
 */
export const diffSuggestedEdits = (
  original: string,
  result: string,
): SuggestedEditsContent => {
  const before = tokenize(original);
  const after = tokenize(result);
  const limit = Math.min(before.length, after.length);
  let start = 0;
  let end = 0;
  while (start < limit && before[start] === after[start]) start++;
  while (end < limit - start && before.at(-1 - end) === after.at(-1 - end)) {
    end++;
  }
  const removed = before.slice(start, before.length - end);
  const added = after.slice(start, after.length - end);
  const compared =
    removed.length * added.length > MAX_COMPARISONS
      ? [{ insert: added, keep: [], remove: removed }]
      : compareWords(removed, added);

  // A stray word kept between two rewrites reads as noise, so it joins them.
  const runs: Run[] = [];
  for (const run of compared) {
    const previous = runs.at(-1);
    const kept = previous ? wordCount(previous.keep) : 0;
    if (
      previous &&
      (kept === 0 ||
        (kept === 1 &&
          Math.max(wordCount(previous.remove), wordCount(previous.insert)) > 2))
    ) {
      previous.remove.push(...previous.keep, ...run.remove);
      previous.insert.push(...previous.keep, ...run.insert);
      previous.keep = run.keep;
    } else {
      runs.push(run);
    }
  }

  const content: (string | SuggestedEdit)[] = [before.slice(0, start).join("")];
  for (const { insert, keep, remove } of runs) {
    if (insert.length + remove.length > 0) {
      content.push({
        id: `edit-${content.length}`,
        insert: insert.join(""),
        remove: remove.join(""),
      });
    }
    content.push(keep.join(""));
  }
  content.push(before.slice(before.length - end).join(""));

  return content.filter(part => part !== "");
};
