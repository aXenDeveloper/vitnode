import {
  BellSlashIcon,
  BookmarkSimpleIcon,
  BookOpenIcon,
  CheckIcon,
  PushPinIcon,
  StarIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";

/** One reader action. The server validates the target, scope and actor independently. */
export type ReadingChange =
  | { progress: number }
  | { muted: boolean }
  | {
      kind: "pin" | "feature";
      scope: number;
      enabled: boolean;
      expiresAt: string | null;
    };

const button =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:ring-2 disabled:opacity-50 pointer-coarse:min-h-11 aria-pressed:bg-muted";

/** Reading controls for a single record. Supply localized labels and a scoped save function. */
export const ReadingControls = ({
  busy,
  canPlace,
  labels: t,
  muted,
  progress,
  onResume,
  onSave,
  position,
  scopes,
  scope,
  onScope,
  active,
}: {
  busy: boolean;
  canPlace: boolean;
  labels: Record<
    | "position"
    | "savePosition"
    | "resume"
    | "markRead"
    | "markUnread"
    | "mute"
    | "unmute"
    | "pin"
    | "feature"
    | "removePin"
    | "removeFeature"
    | "allBlog"
    | "expires"
    | "noExpiry"
    | "oneDay"
    | "oneWeek"
    | "place"
    | "saveFailed"
    | "loadFailed",
    string
  >;
  muted: boolean;
  progress: number;
  onResume: (value: number) => void;
  onSave: (value: ReadingChange) => void;
  position: () => number;
  scope: number;
  onScope: (scope: number) => void;
  scopes: readonly { id: number; name: string }[];
  active: readonly ("pin" | "feature")[];
}) => {
  const [days, setDays] = React.useState(7);
  const place = (kind: "pin" | "feature") => {
    const enabled = !active.includes(kind);
    onSave({
      enabled,
      kind,
      scope,
      expiresAt:
        enabled && days > 0
          ? new Date(Date.now() + days * 86_400_000).toISOString()
          : null,
    });
  };
  return (
    <fieldset
      className="bg-card text-card-foreground flex min-w-0 flex-col gap-3 rounded-xl border p-4"
      disabled={busy}
    >
      <div className="flex items-center justify-between gap-3 text-sm font-medium">
        <span className="inline-flex items-center gap-2">
          <BookOpenIcon aria-hidden size={20} weight="duotone" />
          {t.position}
        </span>
        <span className="tabular-nums">{progress}%</span>
      </div>
      <progress
        aria-label={t.position}
        className="accent-primary h-2 w-full"
        max={100}
        value={progress}
      />
      <div className="flex flex-wrap gap-2">
        {progress > 0 && progress < 100 ? (
          <button
            className={button}
            type="button"
            onClick={() => onResume(progress)}
          >
            <BookOpenIcon aria-hidden weight="duotone" />
            {t.resume}
          </button>
        ) : null}
        <button
          className={button}
          type="button"
          onClick={() => onSave({ progress: position() })}
        >
          <BookmarkSimpleIcon aria-hidden weight="duotone" />
          {t.savePosition}
        </button>
        <button
          className={button}
          type="button"
          onClick={() => onSave({ progress: progress === 100 ? 0 : 100 })}
        >
          <CheckIcon aria-hidden />
          {progress === 100 ? t.markUnread : t.markRead}
        </button>
        <button
          className={button}
          type="button"
          onClick={() => onSave({ muted: !muted })}
        >
          <BellSlashIcon aria-hidden weight="duotone" />
          {muted ? t.unmute : t.mute}
        </button>
      </div>
      {canPlace ? (
        <div className="flex flex-wrap items-end gap-2 border-t pt-3">
          <label className="flex min-w-0 flex-col gap-1 text-sm">
            {t.place}
            <select
              className="bg-background min-h-11 max-w-full rounded-lg border px-2 text-base"
              value={scope}
              onChange={event => onScope(Number(event.target.value))}
            >
              <option value={0}>{t.allBlog}</option>
              {scopes.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-sm">
            {t.expires}
            <select
              className="bg-background min-h-11 max-w-full rounded-lg border px-2 text-base"
              value={days}
              onChange={event => setDays(Number(event.target.value))}
            >
              <option value={0}>{t.noExpiry}</option>
              <option value={1}>{t.oneDay}</option>
              <option value={7}>{t.oneWeek}</option>
            </select>
          </label>
          <button type="button" className={button} onClick={() => place("pin")}>
            <PushPinIcon aria-hidden weight="duotone" />
            {active.includes("pin") ? t.removePin : t.pin}
          </button>
          <button
            type="button"
            className={button}
            onClick={() => place("feature")}
          >
            <StarIcon aria-hidden weight="duotone" />
            {active.includes("feature") ? t.removeFeature : t.feature}
          </button>
        </div>
      ) : null}
    </fieldset>
  );
};
