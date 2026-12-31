import type { ContentFieldLock } from "@vitnode/api/content/live/protocol";

import { CONTENT_FIELD_LOCK_RENEW_MS } from "@vitnode/api/content/live/protocol";
import React from "react";

import type { ContentLiveContextValue } from "./context";

import { useContentFormTransport } from "../form/transport";

export const CONTENT_FIELD_LOCK_BLUR_GRACE_MS = 1_500;

const isExpired = (lock: ContentFieldLock): boolean =>
  Date.parse(lock.expiresAt) <= Date.now();

/**
 * The lock on one field in one language: taken when the field gets focus,
 * renewed while it is held and given back shortly after focus leaves.
 */
export const useFieldLock = ({
  live,
  locale,
  lockable,
  name,
}: {
  live: ContentLiveContextValue;
  locale: null | string;
  /** `false` for a field several people may edit at once. */
  lockable: boolean;
  name: string;
}) => {
  const transport = useContentFormTransport();
  const { autosave, session, spec } = live;

  const [held, setHeld] = React.useState(false);
  const heldRef = React.useRef(false);
  const heldLocaleRef = React.useRef<null | string>(null);
  const busyRef = React.useRef<Promise<void>>(undefined);
  const releaseTimerRef =
    React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const focusedRef = React.useRef(false);

  const lock =
    session.locks.find(
      entry =>
        entry.field === name && entry.locale === locale && !isExpired(entry),
    ) ?? null;
  const lockedByOther =
    lockable &&
    !held &&
    lock !== null &&
    (session.self === null || lock.user.id !== session.self);

  const markHeld = (value: boolean) => {
    heldRef.current = value;
    setHeld(value);
  };

  const request = async (
    action: "acquire" | "release" | "renew",
    lockLocale: null | string,
  ) =>
    await transport.lock(spec.contentTypeId, live.itemId, {
      action,
      field: name,
      locale: lockLocale,
    });

  const acquire = async () => {
    if (heldRef.current || !lockable) return;

    const target = locale;
    const result = await request("acquire", target);
    if (result.lock) {
      session.rememberSelf(result.lock.user.id);
      heldLocaleRef.current = target;
      markHeld(focusedRef.current);
      if (!focusedRef.current) await request("release", target);

      return;
    }
    void session.refreshLocks();
  };

  const release = async () => {
    if (!heldRef.current) return;

    await autosave.flush();
    markHeld(false);
    await request("release", heldLocaleRef.current);
  };

  const renew = async () => {
    if (!heldRef.current) return;

    const result = await request("renew", heldLocaleRef.current);
    if (result.lock) return;

    markHeld(false);
    if (focusedRef.current) await acquire();
    else void session.refreshLocks();
  };

  const actionsRef = React.useRef({ acquire, release, renew });
  React.useEffect(() => {
    actionsRef.current = { acquire, release, renew };
  });

  const run = (action: "acquire" | "release" | "renew") => {
    const task = async () => {
      await actionsRef.current[action]();
    };
    busyRef.current = (busyRef.current ?? Promise.resolve()).then(task, task);
  };

  React.useEffect(() => {
    if (!held) return;

    const timer = setInterval(() => {
      run("renew");
    }, CONTENT_FIELD_LOCK_RENEW_MS);

    return () => {
      clearInterval(timer);
    };
  }, [held]);

  React.useEffect(
    () => () => {
      clearTimeout(releaseTimerRef.current);
      if (heldRef.current) run("release");
    },
    [],
  );

  React.useEffect(() => {
    // Focused but not held yet: the request on its way may be for the language
    // shown before.
    const settled = heldRef.current
      ? heldLocaleRef.current === locale
      : !focusedRef.current;
    if (settled) return;

    run("release");
    if (focusedRef.current) run("acquire");
  }, [locale]);

  const onFocus = () => {
    focusedRef.current = true;
    clearTimeout(releaseTimerRef.current);
    session.focus(name, locale);
    if (!lockedByOther) run("acquire");
  };

  const onBlur = () => {
    focusedRef.current = false;
    session.focus(null, locale);
    clearTimeout(releaseTimerRef.current);
    releaseTimerRef.current = setTimeout(() => {
      if (!focusedRef.current) run("release");
    }, CONTENT_FIELD_LOCK_BLUR_GRACE_MS);
  };

  return {
    focusedRef,
    held,
    heldRef,
    onBlur,
    onFocus,
    /** The lock that keeps this editor out, when someone else holds one. */
    otherLock: lockedByOther ? lock : null,
  };
};

export type ContentFieldLockState = ReturnType<typeof useFieldLock>;
