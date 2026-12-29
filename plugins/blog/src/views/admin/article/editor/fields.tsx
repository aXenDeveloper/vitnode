import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { AutoFormLabel } from "@vitnode/core/components/form/common/label";
import {
  type MultiLangFieldProps,
  MultiLangLabel,
  useMultiLangField,
} from "@vitnode/core/components/form/fields/multi-lang";
import {
  FormControl,
  FormMessage,
  useFormDescriptionId,
} from "@vitnode/core/components/ui/form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@vitnode/core/components/ui/input-group";
import { useContentForm } from "@vitnode/core/content/admin-form";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { RECOMMENDED_LENGTH } from "./readiness";

/** `n / max` against a recommended length; `text-warn` past it. */
export const CharacterCount = ({
  field,
  value,
}: {
  field: keyof typeof RECOMMENDED_LENGTH;
  value: string;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.counter");
  const max = RECOMMENDED_LENGTH[field];
  const over = value.length > max;

  return (
    <span
      className={cn(
        "text-xs whitespace-nowrap tabular-nums transition-colors duration-150",
        over ? "text-warn" : "text-muted-foreground",
      )}
      title={t(field, { max })}
    >
      {value.length}/{max}
      <span className="sr-only">. {t(field, { max })}</span>
    </span>
  );
};

/**
 * The source-language text of a field, set by the editor while translating;
 * the field shows it as a one-line hint under the input.
 */
export interface ArticleFieldSource {
  sourceName: string;
  text: string;
}

export const ArticleFieldSourceContext =
  React.createContext<ArticleFieldSource | null>(null);

const SourceHint = ({ prefix = "" }: { prefix?: string }) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.translate");
  const source = React.use(ArticleFieldSourceContext);
  const descriptionId = useFormDescriptionId();
  if (!source?.text) return null;

  return (
    <p
      className="text-muted-foreground truncate text-xs leading-relaxed"
      id={descriptionId}
      title={source.text}
    >
      <span className="font-medium">
        {t("source_label", { language: source.sourceName })}
      </span>{" "}
      {prefix}
      {source.text}
    </p>
  );
};

/** Where an article lives, before its slug: `delivery.path` in `content/post.ts`. */
const ARTICLE_PATH = "/blog/article/";

/** The site's host, read on the client - the URL prefix before the path. */
const useHost = () =>
  React.useSyncExternalStore(
    () => () => {},
    () => window.location.host,
    () => "",
  );

export const ArticleTitleField = ({ field }: ItemAutoFormComponentProps) => {
  const t = useTranslations("@vitnode/blog");
  const {
    canSelect,
    currentValue,
    languages,
    selected,
    setSelected,
    setValue,
  } = useMultiLangField(field as MultiLangFieldProps["field"]);
  const source = React.use(ArticleFieldSourceContext);
  const descriptionId = useFormDescriptionId();

  return (
    <div className="flex flex-col gap-2">
      <MultiLangLabel
        canSelect={canSelect}
        label={t("content.post.fields.title")}
        languages={languages}
        onSelect={setSelected}
        selected={selected}
      />
      <InputGroup className="h-11">
        <FormControl>
          <InputGroupInput
            className="text-base font-medium md:text-base"
            lang={selected}
            name={field.name}
            onBlur={field.onBlur}
            onChange={event => {
              setValue(event.target.value);
            }}
            placeholder={t("admin.article.editor.title.placeholder")}
            value={currentValue}
          />
        </FormControl>
        <InputGroupAddon align="inline-end">
          <CharacterCount field="title" value={currentValue} />
        </InputGroupAddon>
      </InputGroup>
      {source?.text ? (
        <SourceHint />
      ) : (
        <p
          className="text-muted-foreground text-xs leading-relaxed"
          id={descriptionId}
        >
          {t("admin.article.editor.counter.title", {
            max: RECOMMENDED_LENGTH.title,
          })}
        </p>
      )}
      <FormMessage />
    </div>
  );
};

export const ArticleSlugField = ({ field }: ItemAutoFormComponentProps) => {
  const t = useTranslations("@vitnode/blog.content.post.fields");
  const host = useHost();
  const { currentValue, setValue } = useMultiLangField(
    field as MultiLangFieldProps["field"],
  );

  return (
    <div className="flex flex-col gap-2">
      <AutoFormLabel>{t("friendlyUrl")}</AutoFormLabel>
      <InputGroup>
        <InputGroupAddon className="max-w-[45%] font-normal">
          <span className="truncate">
            {host}
            {ARTICLE_PATH}
          </span>
        </InputGroupAddon>
        <FormControl>
          <InputGroupInput
            autoComplete="off"
            className="ps-0"
            name={field.name}
            onBlur={field.onBlur}
            onChange={event => {
              setValue(event.target.value);
            }}
            spellCheck={false}
            value={currentValue}
          />
        </FormControl>
      </InputGroup>
      <SourceHint prefix={ARTICLE_PATH} />
      <FormMessage />
    </div>
  );
};

export const ArticleCoverAltField = ({ field }: ItemAutoFormComponentProps) => {
  const t = useTranslations("@vitnode/blog");
  const {
    canSelect,
    currentValue,
    languages,
    selected,
    setSelected,
    setValue,
  } = useMultiLangField(field as MultiLangFieldProps["field"]);
  const { files } = useContentForm();
  const cover = files?.coverImage;
  const fileAlt =
    cover && !Array.isArray(cover) ? cover.alts?.[selected] : undefined;

  return (
    <div className="flex flex-col gap-2">
      <MultiLangLabel
        canSelect={canSelect}
        isOptional
        label={t("content.post.fields.coverImageAlt")}
        languages={languages}
        onSelect={setSelected}
        selected={selected}
      />
      <InputGroup>
        <FormControl>
          <InputGroupInput
            lang={selected}
            maxLength={255}
            name={field.name}
            onBlur={field.onBlur}
            onChange={event => {
              setValue(event.target.value);
            }}
            placeholder={
              fileAlt?.trim()
                ? fileAlt
                : t("admin.article.editor.alt.placeholder")
            }
            value={currentValue}
          />
        </FormControl>
        <InputGroupAddon align="inline-end">
          <CharacterCount field="coverImageAlt" value={currentValue} />
        </InputGroupAddon>
      </InputGroup>
      <SourceHint />
      <FormMessage />
    </div>
  );
};
