import { CheckIcon, SwapIcon } from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import { CopyButton } from "@vitnode/core/components/ui/copy-button";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import { TranslatePanel } from "@vitnode/core/components/ui/translate-panel";
import React from "react";

const LANGUAGES = [
  { label: "English", locale: "en" },
  { label: "Polish", locale: "pl" },
];

const TEXT: Record<string, readonly string[]> = {
  "en-friendly": [
    "We’re meeting at the Hilltop Library on Saturday.",
    "We start at 10:00 with a photo walk, then pick the best shots together.",
    "Bring a camera or a phone, the photo walk is free.",
  ],
  "en-formal": [
    "The meeting takes place at the Hilltop Library on Saturday.",
    "It begins at 10:00 with a photo walk, followed by a joint selection of the best pictures.",
    "Bring a camera or a phone. The photo walk is free of charge.",
  ],
  "pl-friendly": [
    "Widzimy się w sobotę w Hilltop Library.",
    "Zaczynamy o 10:00, w planie spacer fotograficzny i wspólny wybór najlepszych zdjęć.",
    "Weź aparat albo telefon, spacer fotograficzny jest za darmo.",
  ],
  "pl-formal": [
    "Spotkanie odbędzie się w sobotę w Hilltop Library.",
    "Rozpoczniemy o 10:00, w programie spacer fotograficzny oraz wspólny wybór najlepszych zdjęć.",
    "Prosimy o zabranie aparatu lub telefonu. Spacer fotograficzny jest bezpłatny.",
  ],
};

const TERMS = [
  { en: "Hilltop Library", pl: "Hilltop Library" },
  { en: "photo walk", pl: "spacer fotograficzny" },
] as const;

const TranslatePanelPreview = () => {
  const [locales, setLocales] = React.useState({ source: "en", target: "pl" });
  const [tone, setTone] = React.useState("friendly");
  // The text on screen. It follows the chosen tone once the translation is back.
  const [translated, setTranslated] = React.useState("friendly");
  const [replaced, setReplaced] = React.useState(false);
  const translating = tone !== translated;

  React.useEffect(() => {
    if (!translating) return;
    const timer = setTimeout(() => setTranslated(tone), 900);

    return () => clearTimeout(timer);
  }, [tone, translating]);

  const source = TEXT[`${locales.source}-friendly`];
  const target = TEXT[`${locales.target}-${translated}`];
  const side = (locale: string) => (locale === "pl" ? "pl" : "en");
  const language = (locale: string) =>
    LANGUAGES.find(option => option.locale === locale) ?? LANGUAGES[0];

  return (
    <TranslatePanel
      card
      className="not-prose w-full"
      glossary={{
        label: "Glossary",
        staysLabel: "stays",
        terms: TERMS.map(term => ({
          source: term[side(locales.source)],
          target: term[side(locales.target)],
        })),
      }}
      languages={{
        onChange: next => {
          setLocales(next);
          setReplaced(false);
        },
        options: LANGUAGES,
        sourceLabel: "Translate from",
        swapLabel: "Swap languages",
        targetLabel: "Translate into",
      }}
      pairs={source.map((sentence, index) => ({
        source: sentence,
        target: target[index],
      }))}
      source={language(locales.source)}
      sourceFooter={
        <span className="inline-flex items-center gap-1">
          <SlidingNumber value={source.join(" ").split(" ").length} /> words
        </span>
      }
      target={language(locales.target)}
      targetFooter={
        <>
          <ToggleGroup
            aria-label="Tone"
            onValueChange={([next]: string[]) => {
              if (!next) return;
              setTone(next);
              setReplaced(false);
            }}
            size="sm"
            value={[tone]}
          >
            <ToggleGroupItem value="formal">Formal</ToggleGroupItem>
            <ToggleGroupItem value="friendly">Friendly</ToggleGroupItem>
          </ToggleGroup>
          <div className="ms-auto flex items-center gap-2">
            <CopyButton
              aria-label="Copy translation"
              content={target.join(" ")}
              disabled={translating}
              size="icon-sm"
            />
            <Button
              disabled={translating || replaced}
              onClick={() => setReplaced(true)}
              size="sm"
            >
              <ActionSwapIcon value={replaced ? "replaced" : "replace"}>
                {replaced ? (
                  <CheckIcon aria-hidden />
                ) : (
                  <SwapIcon aria-hidden weight="duotone" />
                )}
              </ActionSwapIcon>
              <ActionSwapText value={replaced ? "replaced" : "replace"}>
                {replaced ? "Replaced" : "Replace"}
              </ActionSwapText>
            </Button>
          </div>
        </>
      }
      translating={translating}
    />
  );
};

export default TranslatePanelPreview;
