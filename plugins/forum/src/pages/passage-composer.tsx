import type { AutoFormEditor } from "@vitnode/core/components/form/fields/editor";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { PassageRule } from "@/protected/contract";

import { manifest } from "@/manifest.gen";
import { PASSAGE_KINDS, PASSAGE_MAX } from "@/protected/contract";

type EditorCallback = NonNullable<
  React.ComponentProps<typeof AutoFormEditor>["onEditor"]
>;
export type PassageEditor = Parameters<EditorCallback>[0];

export interface PassageDraft {
  rule: PassageRule;
  text: string;
}

const RolePicker = ({
  ids,
  onChange,
  userId,
}: {
  ids: number[];
  onChange: (ids: number[]) => void;
  userId: number;
}) => {
  const locale = useLocale();
  const t = useTranslations("@vitnode/forum.topics.passage");
  const roles = useQuery({
    queryKey: ["forum", "passage-roles", userId],
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "get",
        path: "/passages/roles",
      });
      if (response.status !== 200) throw new Error("Roles unavailable.");

      return await response.json();
    },
  });

  if (roles.isError) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => void roles.refetch()}
      >
        {t("retry")}
      </Button>
    );
  }

  return (
    <fieldset className="flex flex-wrap gap-3" aria-busy={roles.isPending}>
      <legend className="mb-1 text-sm">{t("choose_roles")}</legend>
      {roles.data?.map(({ id, names }) => (
        <label className="flex items-center gap-2 text-sm" key={id}>
          <input
            checked={ids.includes(id)}
            onChange={event =>
              onChange(
                event.target.checked
                  ? [...ids, id]
                  : ids.filter(value => value !== id),
              )
            }
            type="checkbox"
          />
          {names.find(name => name.languageCode === locale)?.name ??
            names[0]?.name ??
            String(id)}
        </label>
      ))}
    </fieldset>
  );
};

const ruleFor = (kind: PassageRule["kind"]): PassageRule => {
  switch (kind) {
    case "roles":
      return { kind, ids: [] };
    case "posts":
      return { kind, minimum: 5 };
    case "date":
      return { kind, at: "" };
    default:
      return { kind };
  }
};

const localDate = (at: string) => {
  const date = new Date(at);

  return at
    ? new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
};

export const PassageComposer = ({
  draft,
  editorRef,
  onChange,
  userId,
}: {
  draft: PassageDraft | null;
  editorRef: React.RefObject<PassageEditor>;
  onChange: (draft: PassageDraft | null) => void;
  userId: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.passage");
  const [invalid, setInvalid] = React.useState(false);

  const begin = () => {
    const editor = editorRef.current;
    let text = "";
    if (editor && !editor.isDestroyed && !editor.state.selection.empty) {
      const { from, to } = editor.state.selection;
      const doc = editor.state.doc;
      // Refuse media, hidden attributes and links. Only plain text moves.
      let plain = true;
      doc.nodesBetween(from, to, node => {
        if ((node.isLeaf && !node.isText) || node.marks.length > 0)
          plain = false;
      });
      text = doc.textBetween(from, to, "\n").trim();
      if (
        !plain ||
        !text ||
        text.length > PASSAGE_MAX ||
        !editor.commands.deleteSelection()
      ) {
        setInvalid(true);

        return;
      }
    }
    setInvalid(false);
    onChange({ text, rule: { kind: "member" } });
  };

  if (!draft) {
    return (
      <div className="flex flex-col items-start gap-1">
        <Button type="button" onClick={begin} variant="outline">
          {t("add")}
        </Button>
        <p className="text-muted-foreground text-sm">{t("move")}</p>
        {invalid ? <p role="alert">{t("plain")}</p> : null}
      </div>
    );
  }

  const { rule } = draft;
  const setRule = (next: PassageRule) => onChange({ ...draft, rule: next });

  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-xl border p-4">
      <legend className="px-1 text-sm font-medium">{t("title")}</legend>
      <p className="text-muted-foreground text-sm">{t("explain")}</p>
      <Textarea
        aria-label={t("title")}
        autoComplete="off"
        maxLength={PASSAGE_MAX}
        minRows={3}
        onChange={event => onChange({ ...draft, text: event.target.value })}
        value={draft.text}
      />
      <label className="flex flex-col gap-1 text-sm">
        {t("condition")}
        <NativeSelect
          onChange={event =>
            setRule(ruleFor(event.target.value as PassageRule["kind"]))
          }
          value={rule.kind}
        >
          {PASSAGE_KINDS.map(kind => (
            <NativeSelectOption value={kind} key={kind}>
              {t(`kind.${kind}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {rule.kind === "roles" ? (
        <RolePicker
          ids={rule.ids}
          onChange={ids => setRule({ ...rule, ids })}
          userId={userId}
        />
      ) : null}
      {rule.kind === "posts" ? (
        <label className="flex flex-col gap-1 text-sm">
          {t("minimum")}
          <Input
            type="number"
            min={1}
            max={10000}
            step={1}
            value={rule.minimum || ""}
            onChange={event =>
              setRule({ ...rule, minimum: Number(event.target.value) })
            }
          />
        </label>
      ) : null}
      {rule.kind === "date" ? (
        <label className="flex flex-col gap-1 text-sm">
          {t("date")}
          <Input
            type="datetime-local"
            value={localDate(rule.at)}
            onChange={event => {
              const next = new Date(event.target.value);
              setRule({
                ...rule,
                at: Number.isFinite(next.getTime()) ? next.toISOString() : "",
              });
            }}
          />
        </label>
      ) : null}
      <Button
        className="self-start"
        type="button"
        variant="outline"
        onClick={() => onChange(null)}
      >
        {t("remove")}
      </Button>
    </fieldset>
  );
};
