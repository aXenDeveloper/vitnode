import { CheckIcon, LinkBreakIcon, LinkIcon } from "@phosphor-icons/react/ssr";
import { useEditorState } from "@tiptap/react";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Toggle } from "@/components/ui/toggle";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { useToolbarEditor } from "../use-toolbar-editor";

export const LinkAction = () => {
  const t = useTranslations("core.global.editor.link");
  const { editor } = useToolbarEditor();
  const inputId = React.useId();
  const pl = useLocale().startsWith("pl");
  const [mode, setMode] = React.useState("link");
  const [open, setOpen] = React.useState(false);
  const [href, setHref] = React.useState("");
  const isLink = useEditorState({
    editor,
    selector: ctx => ctx.editor.isActive("link"),
  });

  const onOpenChange = (next: boolean) => {
    if (next) {
      const selected: unknown = editor.getAttributes("link").presentation;
      setMode(selected === "card" || selected === "embed" ? selected : "link");
      const current: unknown = editor.getAttributes("link").href;
      setHref(typeof current === "string" ? current : "");
    }
    setOpen(next);
  };

  const save = () => {
    const trimmed = href.trim();
    const chain = editor.chain().focus().extendMarkRange("link");
    if (trimmed && !/^https?:\/\//i.test(trimmed)) return;
    if (!trimmed) chain.unsetLink().run();
    else {
      const attrs = {
        href: trimmed,
        presentation: mode === "link" ? null : mode,
      };
      if (editor.state.selection.empty && !isLink) {
        chain
          .insertContent({
            type: "text",
            text: trimmed,
            marks: [{ type: "link", attrs }],
          })
          // unsetLink extends an empty selection and strips the URL just inserted.
          .unsetMark("link")
          .setMeta("preventAutolink", true)
          .run();
      } else {
        chain.setLink(attrs).updateAttributes("link", attrs).run();
      }
    }
    setOpen(false);
  };

  const remove = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setOpen(false);
  };

  return (
    <Popover onOpenChange={onOpenChange} open={open}>
      <TooltipWithContent text={t("label")}>
        <PopoverTrigger
          render={
            <Toggle
              aria-label={t("label")}
              className="size-8"
              pressed={isLink}
              size="sm"
            />
          }
        >
          <LinkIcon aria-hidden />
        </PopoverTrigger>
      </TooltipWithContent>

      <PopoverContent align="start" className="w-80">
        <form
          className="flex flex-col gap-3"
          onSubmit={event => {
            event.preventDefault();
            event.stopPropagation();
            save();
          }}
        >
          <label className="text-sm font-medium" htmlFor={inputId}>
            {t("address")}
          </label>
          <Input
            autoComplete="off"
            className="text-base md:text-sm"
            id={inputId}
            onChange={event => setHref(event.target.value)}
            placeholder="https://"
            spellCheck={false}
            pattern="https?://.+"
            type="url"
            value={href}
          />
          <label className="grid gap-1 text-sm">
            {pl ? "Wyświetl jako" : "Display as"}
            <select
              className="text-foreground rounded px-2 py-1"
              value={mode}
              onChange={event => setMode(event.target.value)}
            >
              <option value="link">Link</option>
              <option value="card">{pl ? "Karta" : "Card"}</option>
              <option value="embed">{pl ? "Osadzone media" : "Embed"}</option>
            </select>
          </label>
          {mode !== "link" && (
            <p className="text-muted-foreground text-xs">
              {pl
                ? "Umieść link HTTPS w osobnym akapicie."
                : "Use an HTTPS link on its own line."}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            {isLink && (
              <Button onClick={remove} size="sm" type="button" variant="ghost">
                <LinkBreakIcon aria-hidden weight="duotone" />
                {t("remove")}
              </Button>
            )}
            <Button size="sm" type="submit">
              <CheckIcon aria-hidden />
              {t("save")}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
};
