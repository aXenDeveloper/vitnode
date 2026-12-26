import type { Question } from "@/contracts";
const decimal = (raw: string) => {
  const value = raw.trim().replace(",", ".");
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)
    ? Number(value)
    : Number.NaN;
};

/** Three underscores represent one blank, including adjacent blanks. */
export const gapCount = (prompt: string) => prompt.split("___").length - 1;

export const matches = (q: Question, answer: string[]) => {
  if (q.type === "number") {
    const value = decimal(answer[0] ?? "");
    const expected = decimal(q.correct[0] ?? "");
    if (
      answer.length !== 1 ||
      !Number.isFinite(value) ||
      !Number.isFinite(expected)
    )
      return false;
    const delta = Math.abs(value - expected);
    // Treat the boundary inclusively when subtracting decimal fractions.
    return (
      delta <= q.tolerance ||
      (q.tolerance > 0 &&
        delta - q.tolerance <=
          Number.EPSILON * Math.max(Math.abs(value), Math.abs(expected)))
    );
  }
  if (q.type === "formula") {
    const input = answer[0]?.trim();
    return (
      answer.length === 1 &&
      !!input &&
      q.correct.some(key => key.trim() === input)
    );
  }
  if (q.type === "matching" || q.type === "ordering" || q.type === "gaps") {
    return (
      answer.length > 0 &&
      answer.length === q.correct.length &&
      answer.every((value, index) =>
        q.type === "gaps"
          ? value.trim().normalize("NFC") ===
            q.correct[index].trim().normalize("NFC")
          : value === q.correct[index],
      )
    );
  }
  const correct = new Set(q.correct);
  return (
    q.type !== "open" &&
    answer.length > 0 &&
    answer.length === q.correct.length &&
    new Set(answer).size === answer.length &&
    answer.every(v => correct.has(v))
  );
};
