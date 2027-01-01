import { useSelector } from "@tanstack/react-form";
import {
  EDITOR_TOOLS,
  zodEditorProfiles,
  type EditorProfiles,
} from "@vitnode/api/lib/site-settings";
import { useState } from "react";
import { useLocale } from "use-intl";

import type { EditorScope } from "@/components/editor-profiles";

import { toolsForEditor } from "@/components/editor-profiles";
import { Button } from "@/components/ui/button";
import { useFormApi } from "@/components/ui/form";

export const editorProfileDefaults = (profiles?: EditorProfiles) =>
  zodEditorProfiles.default(profiles ?? []);

const scopes = ["default", "topic", "reply", "article", "signature"] as const;
const plScopes = ["Domyślny", "Temat", "Odpowiedź", "Artykuł", "Sygnatura"];
const plTools = [
  "Nagłówki",
  "Pogrubienie",
  "Kursywa",
  "Więcej",
  "Kolor",
  "Listy",
  "Link",
  "Emoji",
  "GIF",
  "Tabela",
  "Kod",
  "Wstaw",
];

export const EditorProfilesField = () => {
  const { form } = useFormApi();
  const profiles = useSelector(
    form.store,
    state => state.values.editorProfiles,
  ) as EditorProfiles;

  return (
    <ToolbarSettings
      profiles={profiles ?? []}
      set={next => form.setFieldValue("editorProfiles", next)}
    />
  );
};

export const ToolbarSettings = ({
  profiles,
  set,
}: {
  profiles: EditorProfiles;
  set: (profiles: EditorProfiles) => void;
}) => {
  const pl = useLocale().startsWith("pl");
  const [scope, setScope] = useState<EditorScope>("default");
  const [roleId, setRoleId] = useState("");
  const role = roleId ? Number(roleId) : null;
  const other = profiles.filter(
    row => row.scope !== scope || row.role !== role,
  );
  const tools = toolsForEditor(profiles, scope, role) ?? [...EDITOR_TOOLS];
  const save = (next: typeof tools) =>
    set([...other, { scope, role, tools: next }]);
  const move = (from: number, to: number) => {
    if (
      from < 0 ||
      from >= tools.length ||
      to < 0 ||
      to >= tools.length ||
      from === to
    )
      return;
    const next = [...tools];
    next.splice(to, 0, ...next.splice(from, 1));
    save(next);
  };
  const label = (tool: (typeof tools)[number]) =>
    pl ? plTools[EDITOR_TOOLS.indexOf(tool)] : tool;
  const limited = other.length >= 32;

  return (
    <details className="ring-border rounded-xl p-5 shadow-sm ring-1">
      <summary className="cursor-pointer font-semibold">
        {pl ? "Pasek edytora" : "Editor toolbar"} · {profiles.length}
      </summary>
      <div className="mt-4 flex flex-wrap gap-4">
        <label className="grid gap-1">
          {pl ? "Profil" : "Profile"}
          <select
            className="ring-border rounded p-2 ring-1"
            value={scope}
            onChange={event => setScope(event.target.value as EditorScope)}
          >
            {scopes.map((item, index) => (
              <option key={item} value={item}>
                {pl ? plScopes[index] : item}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          {pl ? "ID głównej roli" : "Primary role ID"}
          <input
            type="text"
            inputMode="numeric"
            placeholder={pl ? "Wszystkie" : "All roles"}
            className="ring-border rounded p-2 ring-1"
            value={roleId}
            onChange={event => {
              if (/^(?:[1-9]\d{0,8})?$/.test(event.target.value))
                setRoleId(event.target.value);
            }}
          />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-1 text-xs" aria-live="polite">
        {tools.map(tool => (
          <span
            className="ring-border rounded px-2 py-1 font-medium capitalize ring-1"
            key={tool}
          >
            {label(tool)}
          </span>
        ))}
      </div>
      <fieldset disabled={limited} className="mt-4 grid gap-2 sm:grid-cols-2">
        {[...tools, ...EDITOR_TOOLS.filter(tool => !tools.includes(tool))].map(
          (tool, i) => (
            <div
              className="flex items-center gap-1"
              key={tool}
              draggable={i < tools.length}
              onDragStart={event =>
                event.dataTransfer.setData("application/x-editor-tool", tool)
              }
              onDragOver={event => event.preventDefault()}
              onDrop={event => {
                event.preventDefault();
                move(
                  tools.findIndex(
                    item =>
                      item ===
                      event.dataTransfer.getData("application/x-editor-tool"),
                  ),
                  i,
                );
              }}
            >
              <label className="flex flex-1 items-center gap-2 capitalize">
                <input
                  type="checkbox"
                  checked={tools.includes(tool)}
                  disabled={tools.length === 1 && tools[0] === tool}
                  onChange={() =>
                    save(
                      tools.includes(tool)
                        ? tools.filter(item => item !== tool)
                        : [...tools, tool],
                    )
                  }
                />
                {label(tool)}
              </label>
              {i < tools.length &&
                [-1, 1].map(delta => (
                  <Button
                    key={delta}
                    variant="ghost"
                    type="button"
                    size="sm"
                    aria-label={
                      label(tool) +
                      (delta === -1
                        ? pl
                          ? " wyżej"
                          : " earlier"
                        : pl
                          ? " niżej"
                          : " later")
                    }
                    disabled={i + delta < 0 || i + delta >= tools.length}
                    onClick={() => move(i, i + delta)}
                  >
                    {delta === -1 ? "↑" : "↓"}
                  </Button>
                ))}
            </div>
          ),
        )}
      </fieldset>
      {limited && (
        <p role="alert">{pl ? "Limit 32 profili" : "32 profile limit"}</p>
      )}
      <Button
        className="mt-3"
        type="button"
        variant="outline"
        disabled={profiles.length === other.length}
        onClick={() => set(other)}
      >
        {pl ? "Przywróć dziedziczenie" : "Inherit toolbar"}
      </Button>
    </details>
  );
};
