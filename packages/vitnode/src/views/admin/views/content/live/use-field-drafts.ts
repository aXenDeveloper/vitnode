import React from "react";

import type { AnyFormFieldApi } from "@/components/form/auto-form";
import type { ContentFormFieldSpec } from "@/content/admin/spec";

import {
  contentApiValueToFormField,
  contentFormFieldToApi,
} from "@/content/admin/spec";

import type { ContentLiveContextValue } from "./context";
import type { ContentFieldLockState } from "./use-field-lock";

import { sameContentValue } from "./values";

/**
 * Queues what is typed while the lock is held for autosave, and applies the
 * drafts of others the rest of the time.
 */
export const useFieldDrafts = ({
  field,
  fieldSpec,
  live,
  locale,
  lock: { focusedRef, held, heldRef },
  lockable,
}: {
  field: AnyFormFieldApi;
  fieldSpec: ContentFormFieldSpec;
  live: ContentLiveContextValue;
  locale: null | string;
  lock: ContentFieldLockState;
  lockable: boolean;
}) => {
  const { autosave, session, spec } = live;
  const { localized = false, name } = fieldSpec;

  const valueKey = JSON.stringify(field.value ?? null);
  const baselineRef = React.useRef<null | string>(null);
  const focusValueRef = React.useRef<null | string>(null);
  const queueChange = React.useEffectEvent(() => {
    if (!held || !lockable) {
      baselineRef.current = null;

      return;
    }
    baselineRef.current ??= focusValueRef.current ?? valueKey;
    if (baselineRef.current === valueKey) return;

    baselineRef.current = "";
    const converted = contentFormFieldToApi(
      spec,
      fieldSpec,
      field.value,
      locale,
    );
    if (converted) autosave.queue(name, locale, converted.value);
  });
  React.useEffect(() => {
    queueChange();
  }, [held, valueKey]);

  const applyDraft = React.useEffectEvent(
    (event: { locale: null | string; values: Record<string, unknown> }) => {
      if (!lockable || !(name in event.values)) return;
      if (heldRef.current && event.locale === locale) return;
      if (localized ? event.locale === null : event.locale !== null) return;

      const next = contentApiValueToFormField(
        fieldSpec,
        event.values[name],
        field.value,
        event.locale,
      );
      if (!sameContentValue(next, field.value)) field.onChange(next);
    },
  );

  const { onDraft } = session;
  // A subscription: `applyDraft` is the listener, and the effect returns its
  // unsubscribe.
  // react-doctor-disable-next-line react-doctor/no-pass-live-state-to-parent
  React.useEffect(() => onDraft(applyDraft), [onDraft]);

  return {
    /** Call before the lock's `onFocus`: what is typed next is compared to this. */
    keepFocusValue: () => {
      if (!focusedRef.current) focusValueRef.current = valueKey;
    },
  };
};
