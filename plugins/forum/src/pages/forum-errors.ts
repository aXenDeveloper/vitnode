import type { ContentPublicWriteRejection } from "@vitnode/core/content";

import { setFormFieldError } from "@vitnode/core/components/form/auto-form";
import { parseContentPublicWriteRejection } from "@vitnode/core/content";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

type FormApi = Parameters<typeof setFormFieldError>[0];

const ISSUE_MESSAGE_KEYS = {
  edit_window_closed: "issues.edit_window_closed",
  filtered_word: "issues.filtered_word",
  moderators_only: "issues.moderators_only",
  new_member_link: "issues.new_member_link",
  not_writable: "issues.not_writable",
  unavailable: "issues.unavailable",
} as const;

// A refused schedule names its own reason on the `schedule` field.
const SCHEDULE_ISSUE_MESSAGE_KEYS = {
  CONTENT_MEMBER_SCHEDULE_INVALID_TIME: "schedule.invalid",
  CONTENT_MEMBER_SCHEDULE_INVALID_TIME_ZONE: "schedule.invalid",
  CONTENT_MEMBER_SCHEDULE_NOT_ALLOWED: "schedule.not_allowed",
  CONTENT_MEMBER_SCHEDULE_QUOTA: "schedule.quota",
  CONTENT_MEMBER_SCHEDULE_RUNNER_UNAVAILABLE: "schedule.runner",
  CONTENT_MEMBER_SCHEDULE_TOO_LATE: "schedule.too_late",
  CONTENT_MEMBER_SCHEDULE_TOO_SOON: "schedule.too_soon",
} as const;

const isScheduleIssueCode = (
  code: string,
): code is keyof typeof SCHEDULE_ISSUE_MESSAGE_KEYS =>
  code in SCHEDULE_ISSUE_MESSAGE_KEYS;

const FIELD_ISSUE_MESSAGE_KEYS = {
  forum: "issues.forum_unavailable",
  parent: "issues.parent_unavailable",
  topic: "issues.topic_unavailable",
} as const;

const REJECTION_MESSAGE_KEYS = {
  CONTENT_FILTERED: "filtered",
  CONTENT_FORBIDDEN: "forbidden",
  CONTENT_INVALID_INPUT: "invalid",
  CONTENT_NOT_FOUND: "not_found",
  CONTENT_UNAUTHENTICATED: "unauthenticated",
  CONTENT_UNAVAILABLE: "unavailable",
} as const satisfies Record<ContentPublicWriteRejection["code"], string>;

const isKnownIssueCode = (
  code: string,
): code is keyof typeof ISSUE_MESSAGE_KEYS => code in ISSUE_MESSAGE_KEYS;

const isPlacementField = (
  field: null | string,
): field is keyof typeof FIELD_ISSUE_MESSAGE_KEYS =>
  field !== null && field in FIELD_ISSUE_MESSAGE_KEYS;

/**
 * Turns a refused public write into field errors where the form has the field,
 * and one toast for everything else - a closed edit window, a moderators-only
 * forum, a comment that can no longer be answered.
 */
export const useForumRejection = (formFields: readonly string[]) => {
  const t = useTranslations("@vitnode/forum.forums.errors");

  const messageOf = (code: string, field: null | string, message = "") => {
    if (isScheduleIssueCode(code)) return t(SCHEDULE_ISSUE_MESSAGE_KEYS[code]);
    if (isKnownIssueCode(code) && code !== "unavailable") {
      // A filtered word's `message` is the words to remove.
      return t(ISSUE_MESSAGE_KEYS[code], { words: message });
    }
    if (isPlacementField(field)) return t(FIELD_ISSUE_MESSAGE_KEYS[field]);

    return t(isKnownIssueCode(code) ? ISSUE_MESSAGE_KEYS[code] : "invalid");
  };

  return async (response: Response, form?: FormApi) => {
    const rejection = parseContentPublicWriteRejection(
      await response.json().catch(() => null),
    );

    const unmatched = (rejection?.issues ?? []).filter(issue => {
      if (!form || issue.field === null || !formFields.includes(issue.field)) {
        return true;
      }
      setFormFieldError(
        form,
        issue.field,
        messageOf(issue.code, issue.field, issue.message),
      );

      return false;
    });

    if (
      (rejection?.code === "CONTENT_INVALID_INPUT" ||
        rejection?.code === "CONTENT_FILTERED") &&
      unmatched.length === 0
    ) {
      return;
    }

    const [first] = unmatched;

    toast.error(t("title"), {
      description: rejection
        ? first &&
          (rejection.code === "CONTENT_INVALID_INPUT" ||
            isKnownIssueCode(first.code) ||
            isScheduleIssueCode(first.code))
          ? messageOf(first.code, first.field, first.message)
          : t(REJECTION_MESSAGE_KEYS[rejection.code])
        : t("unknown"),
    });
  };
};
