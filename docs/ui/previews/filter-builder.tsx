import { ArticleIcon } from "@phosphor-icons/react/ssr";
import { EmptyMessage } from "@vitnode/core/components/ui/empty";
import {
  FilterBuilder,
  type FilterBuilderValue,
} from "@vitnode/core/components/ui/filter-builder";
import { Input } from "@vitnode/core/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import React from "react";

const ARTICLES = [
  { author: "Maya Chen", title: "Spring release notes" },
  { author: "Noah Patel", title: "How to write a good bug report" },
  { author: "Maya Chen", title: "Moving to the new editor" },
  { author: "Ada Nowak", title: "Release checklist for plugin authors" },
];
const AUTHORS = ["Ada Nowak", "Maya Chen", "Noah Patel"];
const FIELDS = [
  { id: "title", label: "Title" },
  { id: "author", label: "Author" },
];

const FilterBuilderPreview = () => {
  const [filters, setFilters] = React.useState<FilterBuilderValue>({
    title: ["release"],
  });
  const title = filters.title?.[0]?.trim().toLowerCase() ?? "";
  const author = filters.author?.[0];
  const results = ARTICLES.filter(
    article =>
      article.title.toLowerCase().includes(title) &&
      (!author || article.author === author),
  );

  return (
    <div className="not-prose bg-background flex w-full flex-col gap-4 rounded-xl border p-3">
      <FilterBuilder
        fields={FIELDS}
        onChange={setFilters}
        renderEditor={({ field, onChange, values }) =>
          field.id === "author" ? (
            <NativeSelect
              aria-label="Author"
              className="w-full"
              onChange={event =>
                onChange(event.target.value ? [event.target.value] : [])
              }
              value={values[0] ?? ""}
            >
              <NativeSelectOption value="">Any author</NativeSelectOption>
              {AUTHORS.map(name => (
                <NativeSelectOption key={name} value={name}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            <Input
              aria-label="Title contains"
              onChange={event =>
                onChange(event.target.value ? [event.target.value] : [])
              }
              placeholder="Title contains…"
              value={values[0] ?? ""}
            />
          )
        }
        value={filters}
      />
      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground text-sm" role="status">
          {results.length} of {ARTICLES.length} articles
        </p>
        <div className="min-h-44 rounded-xl border">
          {results.length ? (
            <ul className="divide-y">
              {results.map(article => (
                <li className="px-4 py-2.5 text-sm" key={article.title}>
                  <p className="font-medium">{article.title}</p>
                  <p className="text-muted-foreground">{article.author}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyMessage
              icon={<ArticleIcon aria-hidden weight="duotone" />}
              illustration="search"
            >
              No articles match these filters.
            </EmptyMessage>
          )}
        </div>
      </div>
    </div>
  );
};

export default FilterBuilderPreview;
