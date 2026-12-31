import { useSelector } from "@tanstack/react-form";
import { zodEditorEmojiPacks } from "@vitnode/api/lib/site-settings";
import { useLocale } from "use-intl";

import type { EditorEmojiSection } from "@/components/editor-provider";

import { Button } from "@/components/ui/button";
import { useFormApi } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { getVitNodeConfig } from "@/vitnode.config";

export const EmojiPacksField = () => {
  const { form } = useFormApi();
  const saved = useSelector(form.store, state => state.values.emojiPacks) as
    | EditorEmojiSection[]
    | null;
  const inherited = getVitNodeConfig().editor?.emojis ?? [];
  const packs = saved ?? inherited;

  return (
    <EmojiPacksEditor
      packs={packs}
      inherited={saved == null}
      set={next => form.setFieldValue("emojiPacks", next)}
    />
  );
};

export const EmojiPacksEditor = ({
  packs,
  inherited,
  set,
}: {
  packs: EditorEmojiSection[];
  inherited: boolean;
  set: (packs: EditorEmojiSection[] | null) => void;
}) => {
  const pl = useLocale().startsWith("pl");
  const blank = () => ({ name: "", src: "" });
  const result = zodEditorEmojiPacks.safeParse(packs);

  return (
    <details className="ring-border rounded-xl p-5 shadow-sm ring-1">
      <summary className="cursor-pointer font-semibold">
        {pl ? "Pakiety emotikon" : "Emoji packs"} · {packs.length}
      </summary>
      <div className="mt-4 grid gap-5">
        {packs.map((pack, i) => {
          const update = (patch: Partial<EditorEmojiSection>) =>
            set(
              packs.map((other, index) =>
                index === i ? { ...pack, ...patch } : other,
              ),
            );

          return (
            <fieldset key={i} className="grid min-w-0 gap-3">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={pl ? "Nazwa pakietu" : "Pack name"}
                  maxLength={64}
                  value={pack.label}
                  onChange={event => update({ label: event.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => set(packs.filter((_, n) => n !== i))}
                >
                  {pl ? "Usuń pakiet" : "Remove pack"}
                </Button>
              </div>
              {pack.emojis.map((item, j) => {
                const edit = (patch: Partial<typeof item>) =>
                  update({
                    emojis: pack.emojis.map((other, index) =>
                      index === j ? { ...item, ...patch } : other,
                    ),
                  });

                return (
                  <div
                    className="grid min-w-0 items-center gap-2 sm:grid-cols-[2rem_1fr_2fr_1fr_auto]"
                    key={j}
                  >
                    <span>
                      {result.success && (
                        <img
                          alt={item.name}
                          src={item.src}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          width={28}
                          height={28}
                        />
                      )}
                    </span>
                    <Input
                      aria-label={pl ? "Skrót" : "Shortcode"}
                      placeholder="coffee"
                      maxLength={40}
                      value={item.name}
                      onChange={event => edit({ name: event.target.value })}
                    />
                    <Input
                      aria-label="URL"
                      placeholder="/emoji/coffee.png"
                      maxLength={512}
                      value={item.src}
                      onChange={event => edit({ src: event.target.value })}
                    />
                    <Input
                      aria-label={pl ? "Tagi" : "Tags"}
                      placeholder="latte, brew"
                      value={item.tags?.join(",") ?? ""}
                      onChange={event =>
                        edit({
                          tags: event.target.value
                            ? event.target.value.split(",")
                            : [],
                        })
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={pack.emojis.length === 1}
                      onClick={() =>
                        update({
                          emojis: pack.emojis.filter((_, n) => n !== j),
                        })
                      }
                    >
                      {pl ? "Usuń" : "Remove"}
                    </Button>
                  </div>
                );
              })}
              <Button
                variant="outline"
                type="button"
                disabled={pack.emojis.length >= 64}
                onClick={() => update({ emojis: [...pack.emojis, blank()] })}
              >
                {pl ? "Dodaj emotikonę" : "Add emoji"}
              </Button>
            </fieldset>
          );
        })}
        {!result.success && !inherited && (
          <p role="alert" className="text-destructive text-sm">
            {pl
              ? "Sprawdź nazwy pakietów, unikalne skróty, tagi i adresy grafik."
              : "Check pack names, unique lowercase shortcodes, tags and image URLs."}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={packs.length >= 12}
            onClick={() => set([...packs, { label: "", emojis: [blank()] }])}
          >
            {pl ? "Dodaj pakiet" : "Add pack"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={inherited}
            onClick={() => set(null)}
          >
            {pl ? "Użyj ustawień aplikacji" : "Use app defaults"}
          </Button>
        </div>
      </div>
    </details>
  );
};
