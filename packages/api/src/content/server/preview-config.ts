import type { RegisteredContentType } from "../registry";

import { CONFIG } from "../../lib/config";

/** Whether a configured origin is a URL the preview link builder can use. */
const originProblem = (name: string, read: () => URL): null | string => {
  try {
    read();

    return null;
  } catch {
    return `${name} is not a valid absolute URL, so preview links cannot be built.`;
  }
};

/**
 * Everything standing between this install and a working preview link: only the
 * origins, because the install generates its own signing key (see
 * `ensureContentPreviewSecret`).
 */
export const contentPreviewConfigProblems = (): string[] => {
  const problems = [
    originProblem("VITNODE_WEB_URL", () => CONFIG.web),
    // With no separate API, an invalid web URL was already reported above.
    process.env.VITNODE_API_URL === undefined
      ? null
      : originProblem("VITNODE_API_URL", () => CONFIG.api),
  ];

  return problems.filter((problem): problem is string => problem !== null);
};

/**
 * Says, at boot, that this install has preview enabled but cannot build a link.
 * Called once, after every plugin's content types are known.
 *
 * A warning in every environment, fatal in none: one content type's opt-in
 * feature must not become a boot requirement for the entire API.
 */
export const warnAboutContentPreviewConfig = ({
  contentTypes,
}: {
  contentTypes: RegisteredContentType[];
}): void => {
  const previewable = contentTypes.filter(
    entry => entry.definition.editorial.preview.enabled,
  );
  if (previewable.length === 0) return;

  const problems = contentPreviewConfigProblems();
  if (problems.length === 0) return;

  const names = previewable.map(entry => entry.definition.id).join(", ");

  // oxlint-disable-next-line no-console
  console.warn(
    `[Content Engine] ${names} ${previewable.length === 1 ? "has" : "have"} \`editorial.preview\` enabled, but preview links cannot be built: ${problems.join(" ")} Preview stays disabled until then.`,
  );
};
