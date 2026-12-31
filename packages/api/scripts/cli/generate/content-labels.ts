import type { GenerateContext } from "./generators";

const LOCALE = "src/locales/en.json";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const mergeMissing = (
  target: Record<string, unknown>,
  extra: Record<string, unknown>,
) => {
  for (const [key, value] of Object.entries(extra)) {
    const current = Object.hasOwn(target, key) ? target[key] : undefined;
    if (current === undefined) target[key] = value;
    else if (isRecord(current) && isRecord(value)) mergeMissing(current, value);
  }
};

export const planLabels = (
  ctx: GenerateContext,
  labels: Record<string, unknown>,
): void => {
  const source = ctx.plan.read(LOCALE);
  let messages: unknown = null;
  try {
    messages = source === null ? null : JSON.parse(source);
  } catch {
    messages = null;
  }

  if (
    source === null ||
    !isRecord(messages) ||
    `${JSON.stringify(messages, null, 2)}\n` !== source
  ) {
    ctx.notes.push(
      `Add these labels to ${LOCALE} by hand (it is missing or not plain two-space JSON):`,
    );
    ctx.notes.push(JSON.stringify(labels, null, 2));

    return;
  }

  const merged = structuredClone(messages);
  mergeMissing(merged, labels);
  const next = `${JSON.stringify(merged, null, 2)}\n`;
  if (next !== source)
    ctx.plan.update(LOCALE, next, "AdminCP labels for the content type");
};
