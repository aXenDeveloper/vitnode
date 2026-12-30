import type {
  ContentFileDescriptor,
  ContentFileFieldValue,
} from "@vitnode/api/content/files";
import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentReferenceListItem } from "@vitnode/api/content/server/list-references";
import type { ContentLabels } from "@vitnode/api/content/server/service";

import {
  CheckCircleIcon,
  CheckIcon,
  FileIcon,
  ImageIcon,
  MinusIcon,
  NotePencilIcon,
} from "@phosphor-icons/react/ssr";
import { isContentPublished } from "@vitnode/api/content/publication";
import { isRichTextDocument } from "@vitnode/api/content/rich-text/document";
import { richTextToPlainText } from "@vitnode/api/content/rich-text/plain-text";
import { useTranslations } from "use-intl";

import type { ContentColumnSpec } from "@/content/admin/spec";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { ValueSwap } from "@/components/ui/value-swap";
import { UserFormat } from "@/components/user-format";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";

import { useContentContainerOptions } from "../lib/container-field";
import { ContentHiddenIcon } from "../lib/hidden-badge";

export interface ContentRowData extends Record<string, unknown> {
  files?: Record<string, ContentFileFieldValue>;
  id: ContentId;
  labels: ContentLabels;
  localizedValues?: Record<string, unknown>;
  references?: Record<string, ContentReferenceListItem[]>;
}

export const contentCellValue = (
  row: ContentRowData,
  spec: ContentColumnSpec,
): unknown =>
  spec.localized === true ? row.localizedValues?.[spec.name] : row[spec.name];

const Empty = ({ label }: { label: string }) => (
  <span className="text-muted-foreground">{label}</span>
);

/** Only the shapes a column can actually hold - never "[object Object]". */
const asText = (value: unknown): string => {
  switch (typeof value) {
    case "bigint":
    case "boolean":
    case "number":
    case "string":
      return String(value);
    default:
      return "";
  }
};

const singleFileOf = (
  row: ContentRowData,
  name: string,
): ContentFileDescriptor | null => {
  const entry = row.files?.[name];

  return entry === undefined || Array.isArray(entry) ? null : entry;
};

const ContentFileThumbnail = ({
  file,
}: {
  file: ContentFileDescriptor | null;
}) => {
  // A url as well as an image MIME type: a `core_files` row stores a `key`
  // and the url is built at read time from the configured storage adapter, so
  // an installation with no `storage.adapter` describes every file with
  // `url: ""`. `<img src="">` makes the browser re-request the document.
  const image =
    file !== null &&
    file.url !== "" &&
    (file.mimeType ?? "").startsWith("image/");

  return (
    <span
      aria-hidden
      className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md"
    >
      {image ? (
        <img
          alt=""
          className="size-full object-cover"
          loading="lazy"
          src={file.url}
        />
      ) : file ? (
        <FileIcon aria-hidden className="size-4" weight="duotone" />
      ) : (
        <ImageIcon aria-hidden className="size-4" weight="duotone" />
      )}
    </span>
  );
};

const ContentReferenceList = ({
  emptyLabel,
  items,
  kind,
}: {
  emptyLabel: string;
  items: readonly ContentReferenceListItem[];
  kind: "relation" | "user";
}) => {
  if (items.length === 0) return <Empty label={emptyLabel} />;

  if (kind === "user") {
    return (
      <ul className="flex max-w-xs flex-wrap items-center gap-x-1 gap-y-1">
        {items.map((item, index) => (
          <li className="flex min-w-0 items-center" key={item.value}>
            <UserFormat
              format
              user={{
                name: item.label,
                role: item.role ?? { color: null, prefix: null },
              }}
            />
            {index < items.length - 1 && (
              <span aria-hidden className="text-muted-foreground">
                ,
              </span>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="flex max-w-xs flex-wrap items-center gap-x-3 gap-y-1">
      {items.map(item => (
        <li className="flex min-w-0 items-center" key={item.value}>
          <Badge variant="secondary">
            {!!item.color && (
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
              />
            )}
            {item.label}
          </Badge>
        </li>
      ))}
    </ul>
  );
};

const ContentContainerCellValue = ({
  definitionId,
  value,
}: {
  definitionId: string | undefined;
  value: number;
}) => {
  const { query } = useContentContainerOptions(definitionId);
  const name = query.data?.find(container => container.id === value)?.name;

  return name === undefined ? (
    <span className="text-muted-foreground tabular-nums">#{value}</span>
  ) : (
    <Badge variant="secondary">{name}</Badge>
  );
};

const ContentBooleanCellValue = ({ value }: { value: boolean }) => {
  const t = useTranslations("core.content.form.boolean");

  return value ? (
    <CheckIcon aria-label={t("on")} className="size-4" role="img" />
  ) : (
    <MinusIcon
      aria-label={t("off")}
      className="text-muted-foreground size-4"
      role="img"
    />
  );
};

export interface ContentStatusLabels {
  draft: string;
  published: string;
}

interface ContentCellProps {
  emptyLabel: string;
  hiddenLabel?: string;
  /** The record's own page, when the list opens one. */
  href?: string;
  row: ContentRowData;
  spec: ContentColumnSpec;
  statusLabels: ContentStatusLabels;
}

const ContentCellValue = ({
  emptyLabel,
  href,
  row,
  spec,
  statusLabels,
}: ContentCellProps) => {
  const value = contentCellValue(row, spec);

  if (spec.kind === "file") {
    const file = singleFileOf(row, spec.name);
    if (!file) return <Empty label={emptyLabel} />;

    return (
      <span className="flex min-w-0 items-center gap-2">
        <ContentFileThumbnail file={file} />
        <span className="truncate">{file.name}</span>
      </span>
    );
  }

  if (
    spec.multiple === true &&
    (spec.kind === "relation" || spec.kind === "user")
  ) {
    return (
      <ContentReferenceList
        emptyLabel={emptyLabel}
        items={row.references?.[spec.name] ?? []}
        kind={spec.kind}
      />
    );
  }

  if (spec.kind === "relation" || spec.kind === "user") {
    const label = row.labels[spec.name];

    return label === null || label === undefined ? (
      <Empty label={emptyLabel} />
    ) : (
      <span className="truncate">{label}</span>
    );
  }

  if (value === null || value === undefined || value === "") {
    return <Empty label={emptyLabel} />;
  }

  switch (spec.kind) {
    case "boolean":
      return <ContentBooleanCellValue value={value === true} />;

    case "container":
      return typeof value === "number" ? (
        <ContentContainerCellValue
          definitionId={spec.containerDefinitionId}
          value={value}
        />
      ) : (
        <Empty label={emptyLabel} />
      );

    case "dateTime":
      return <DateFormat date={value as Date | string} />;

    case "enum": {
      const key = asText(value);

      return <Badge variant="secondary">{spec.options?.[key] ?? key}</Badge>;
    }

    case "number":
      return <span className="tabular-nums">{asText(value)}</span>;

    case "publication": {
      const published = isContentPublished(value);

      return (
        <Badge
          className="duration-200 motion-reduce:transition-none"
          variant={published ? "default" : "secondary"}
        >
          <ValueSwap swapKey={published ? "published" : "draft"}>
            <span className="flex items-center gap-1">
              {published ? (
                <CheckCircleIcon
                  aria-hidden
                  className="size-3"
                  weight="duotone"
                />
              ) : (
                <NotePencilIcon
                  aria-hidden
                  className="size-3"
                  weight="duotone"
                />
              )}
              {published ? statusLabels.published : statusLabels.draft}
            </span>
          </ValueSwap>
        </Badge>
      );
    }

    case "richText":
      return (
        <span className="line-clamp-2 max-w-sm whitespace-normal">
          {isRichTextDocument(value) ? richTextToPlainText(value) : ""}
        </span>
      );

    case "system":
      return spec.name === "id" ? (
        <span className="tabular-nums">{asText(value)}</span>
      ) : (
        <DateFormat date={value as Date | string} />
      );

    default:
      return (
        <span
          className="line-clamp-2 w-fit max-w-sm whitespace-normal"
          {...(href && spec.title ? sharedItemPart(href, "title") : {})}
        >
          {asText(value)}
        </span>
      );
  }
};

const ContentCellTitle = (props: ContentCellProps) =>
  props.spec.title && props.hiddenLabel !== undefined ? (
    <span className="flex min-w-0 items-center gap-2">
      <ContentHiddenIcon
        className="size-4"
        label={props.hiddenLabel}
        row={{ hiddenAt: props.row.hiddenAt }}
      />
      <ContentCellValue {...props} />
    </span>
  ) : (
    <ContentCellValue {...props} />
  );

export const ContentCell = (props: ContentCellProps) =>
  props.spec.thumbnail === undefined ? (
    <ContentCellTitle {...props} />
  ) : (
    <span className="flex min-w-0 items-center gap-3">
      <ContentFileThumbnail
        file={singleFileOf(props.row, props.spec.thumbnail)}
      />
      <ContentCellTitle {...props} />
    </span>
  );
