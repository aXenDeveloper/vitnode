import type {
  ContentFieldLock,
  ContentLiveMember,
} from "@vitnode/api/content/live/protocol";

import React from "react";
import { useTranslations } from "use-intl";

import type { AnyFormFieldApi } from "@/components/form/auto-form";
import type { ContentFormFieldSpec } from "@/content/admin/spec";

import { useMultiLangLanguage } from "@/components/form/fields/multi-lang-language";
import {
  type MultiLangPresence,
  MultiLangPresenceContext,
  MultiLangShownLanguageContext,
} from "@/components/form/fields/multi-lang-presence";
import { EditorCollaborationContext } from "@/components/tiptap/collaboration";

import type { ContentLiveContextValue } from "./context";
import type { ContentLiveOutlineMember } from "./outline";
import type { ContentLiveSession } from "./use-session";

import { useContentLive } from "./context";
import { ContentLiveFieldOutline } from "./outline";
import { ContentLiveLanguagePresence, useContentLiveNames } from "./presence";
import {
  contentLiveFieldEditors,
  contentLiveLanguageEditors,
} from "./presence-model";
import {
  ContentLiveRichTextFieldContext,
  renderContentLiveCollaborativeEditor,
} from "./rich-text-field";
import { useFieldDrafts } from "./use-field-drafts";
import { useFieldLock } from "./use-field-lock";

export { CONTENT_FIELD_LOCK_BLUR_GRACE_MS } from "./use-field-lock";

const LockNotice = ({
  id,
  lock,
}: {
  id: string;
  lock: ContentFieldLock | null;
}) => {
  const t = useTranslations("core.content.live");

  return (
    <p aria-live="polite" className="sr-only" id={id}>
      {lock ? (
        <>
          {lock.user.name} {t("is_editing")}. {t("locked_desc")}
        </>
      ) : null}
    </p>
  );
};

/** Who is outlined on the field: whoever holds its lock, then the others in it. */
const outlineMembers = (
  editors: readonly ContentLiveMember[],
  session: ContentLiveSession,
  lock: ContentFieldLock | null,
): readonly ContentLiveOutlineMember[] => {
  if (!lock) return editors;

  return [
    {
      avatarColor:
        session.members.find(member => member.userId === lock.user.id)
          ?.avatarColor ?? null,
      name: lock.user.name,
      userId: lock.user.id,
    },
    ...editors.filter(member => member.userId !== lock.user.id),
  ];
};

const languagePresenceOf = (
  session: ContentLiveSession,
  field: string,
): MultiLangPresence => ({
  busy: code =>
    contentLiveLanguageEditors(session.members, session, {
      field,
      locale: code,
    }).length > 0,
  marker: code => (
    <ContentLiveLanguagePresence
      className="ms-auto"
      field={field}
      locale={code}
    />
  ),
});

const LiveField = ({
  children,
  field,
  fieldSpec,
  live,
}: {
  children: React.ReactNode;
  field: AnyFormFieldApi;
  fieldSpec: ContentFormFieldSpec;
  live: ContentLiveContextValue;
}) => {
  const t = useTranslations("core.content.live.presence");
  const names = useContentLiveNames();
  const pinned = useMultiLangLanguage();
  const badgeId = React.useId();
  const presenceId = React.useId();
  const { session } = live;
  const name = fieldSpec.name;
  const localized = fieldSpec.localized === true;
  const [shown, setShown] = React.useState<null | string>(null);
  const locale = localized ? (pinned ?? shown ?? live.locale) : null;
  const coEdited = fieldSpec.kind === "richText" && live.coEditing;
  const lockable = !coEdited;

  const lock = useFieldLock({ live, locale, lockable, name });
  const { otherLock } = lock;
  const { keepFocusValue } = useFieldDrafts({
    field,
    fieldSpec,
    live,
    locale,
    lock,
    lockable,
  });

  const editors = session.live
    ? contentLiveFieldEditors(session.members, session, { field: name, locale })
    : [];
  const describedBy =
    [otherLock ? badgeId : null, editors.length > 0 ? presenceId : null]
      .filter(Boolean)
      .join(" ") || undefined;
  const languagePresence =
    localized && session.live ? languagePresenceOf(session, name) : null;

  let content = children;
  if (coEdited) {
    content = (
      <ContentLiveRichTextFieldContext value={name}>
        <EditorCollaborationContext
          value={renderContentLiveCollaborativeEditor}
        >
          {content}
        </EditorCollaborationContext>
      </ContentLiveRichTextFieldContext>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <fieldset
        aria-describedby={describedBy}
        className="relative flex min-w-0 flex-col gap-3"
        disabled={otherLock !== null}
        onBlurCapture={event => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next))
            return;

          lock.onBlur();
        }}
        onFocusCapture={() => {
          keepFocusValue();
          lock.onFocus();
        }}
      >
        <MultiLangShownLanguageContext value={setShown}>
          <MultiLangPresenceContext value={languagePresence}>
            {content}
          </MultiLangPresenceContext>
        </MultiLangShownLanguageContext>
        <ContentLiveFieldOutline
          members={coEdited ? [] : outlineMembers(editors, session, otherLock)}
        />
      </fieldset>
      {editors.length > 0 ? (
        <span className="sr-only" id={presenceId}>
          {t("field", {
            count: editors.length,
            names: names(editors),
          })}
        </span>
      ) : null}
      <LockNotice id={badgeId} lock={otherLock} />
    </div>
  );
};

export const ContentLiveField = ({
  children,
  field,
  fieldSpec,
}: {
  children: React.ReactNode;
  field: AnyFormFieldApi;
  fieldSpec: ContentFormFieldSpec;
}) => {
  const live = useContentLive();
  if (!live) return <>{children}</>;

  return (
    <LiveField field={field} fieldSpec={fieldSpec} live={live}>
      {children}
    </LiveField>
  );
};
