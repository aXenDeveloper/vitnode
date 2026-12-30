import {
  ArrowBendUpLeftIcon,
  DownloadSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import { DateFormat } from "@vitnode/core/components/date-format";
import { AttachmentFileIcon } from "@vitnode/core/components/ui/attachment";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import React from "react";
import { useTranslations } from "use-intl";

import type { SharedKind, SharedPage } from "@/client/api";
import type { ChatFile } from "@/contract/messages";

import { chatFileUrl } from "@/client/api";
import { sharedQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { useFileSize } from "@/ui/message/use-file-size";

import { LoadMore, PartEmpty, PartError } from "./load-state";

const KINDS: readonly SharedKind[] = ["image", "file", "link"];
type Item = SharedPage["items"][number];

const keyOf = (item: Item): string =>
  `${item.messageId}:${item.file?.id ?? item.url}`;

const JumpButton = ({
  item,
  onJump,
}: {
  item: Item;
  onJump: (sequence: number) => void;
}) => {
  const t = useTranslations("@vitnode/chats.group.details");

  return (
    <TooltipWithContent text={t("jump")}>
      <Button
        aria-label={t("jump")}
        className="pointer-coarse:size-11"
        onClick={() => {
          onJump(item.sequence);
        }}
        size="icon-sm"
        variant="ghost"
      >
        <ArrowBendUpLeftIcon aria-hidden="true" />
      </Button>
    </TooltipWithContent>
  );
};

const MediaGrid = ({
  files,
  onJump,
}: {
  files: (Item & { file: ChatFile })[];
  onJump: (sequence: number) => void;
}) => {
  const t = useTranslations("@vitnode/chats.group.shared");

  return (
    <ul className="grid grid-cols-3 gap-1.5">
      {files.map(item => (
        <li key={keyOf(item)}>
          <button
            aria-label={t("show_image", { name: item.file.name })}
            className="bg-muted focus-visible:outline-ring block aspect-square w-full overflow-hidden rounded-md outline-offset-2 focus-visible:outline-2"
            onClick={() => {
              onJump(item.sequence);
            }}
            type="button"
          >
            {item.file.available ? (
              <img
                alt=""
                className="size-full object-cover"
                decoding="async"
                loading="lazy"
                src={chatFileUrl(item.file.id)}
              />
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
};

const FileRow = ({
  file,
  item,
  onJump,
}: {
  file: ChatFile;
  item: Item;
  onJump: (sequence: number) => void;
}) => {
  const t = useTranslations("@vitnode/chats.group.shared");
  const formatSize = useFileSize();

  return (
    <li className="flex min-h-13 items-center gap-3 py-1.5">
      <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md [&_svg]:size-5">
        <AttachmentFileIcon name={file.name} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{file.name}</span>
        <span className="text-muted-foreground truncate text-xs">
          {file.available ? formatSize(file.size) : t("unavailable")}
        </span>
      </div>
      <JumpButton item={item} onJump={onJump} />
      {file.available ? (
        <TooltipWithContent text={t("download", { name: file.name })}>
          <a
            aria-label={t("download", { name: file.name })}
            className={buttonVariants({
              className: "pointer-coarse:size-11",
              size: "icon-sm",
              variant: "ghost",
            })}
            download={file.name}
            href={chatFileUrl(file.id, { download: true })}
          >
            <DownloadSimpleIcon aria-hidden="true" weight="duotone" />
          </a>
        </TooltipWithContent>
      ) : null}
    </li>
  );
};

const LinkRow = ({
  item,
  onJump,
  url,
}: {
  item: Item;
  onJump: (sequence: number) => void;
  url: string;
}) => {
  const t = useTranslations("@vitnode/chats.group.shared");

  return (
    <li className="flex min-h-13 items-center gap-3 py-1.5">
      <div className="flex min-w-0 flex-1 flex-col">
        <a
          className="truncate text-sm font-medium underline-offset-4 hover:underline"
          href={url}
          rel="noopener noreferrer nofollow ugc"
          target="_blank"
        >
          {url.replace(/^https?:\/\/(?:www\.)?/, "")}
          <span className="sr-only"> ({t("new_tab")})</span>
        </a>
        <span className="text-muted-foreground text-xs">
          <DateFormat date={item.createdAt} />
        </span>
      </div>
      <JumpButton item={item} onJump={onJump} />
    </li>
  );
};

/** Images, files and links sent in a conversation, newest first. */
export const SharedTab = ({
  conversationId,
  onJump,
}: {
  conversationId: number;
  onJump: (sequence: number) => void;
}) => {
  const t = useTranslations("@vitnode/chats.group.shared");
  const viewerId = useViewerId() ?? 0;
  const [kind, setKind] = React.useState<SharedKind>("image");
  const query = useInfiniteQuery(
    sharedQueryOptions({ conversationId, kind, viewerId }),
  );
  const items = query.data?.pages.flatMap(page => page.items) ?? [];

  return (
    <div className="flex flex-col gap-3">
      <ToggleGroup
        aria-label={t("label")}
        className="w-full"
        onValueChange={([next]) => {
          const chosen = KINDS.find(value => value === next);
          if (chosen) setKind(chosen);
        }}
        value={[kind]}
        variant="outline"
      >
        {KINDS.map(value => (
          <ToggleGroupItem className="flex-1" key={value} value={value}>
            {t(value)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {query.isPending ? (
        <div aria-hidden="true" className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton className="aspect-square rounded-md" key={index} />
          ))}
        </div>
      ) : query.isError && items.length === 0 ? (
        <PartError
          isRetrying={query.isFetching}
          onRetry={() => void query.refetch()}
          text={t("error")}
        />
      ) : items.length === 0 ? (
        <PartEmpty description={t("empty_desc")} title={t(`empty_${kind}`)} />
      ) : kind === "image" ? (
        <MediaGrid
          files={items.flatMap(item =>
            item.file ? [{ ...item, file: item.file }] : [],
          )}
          onJump={onJump}
        />
      ) : (
        <ul className="flex flex-col divide-y">
          {items.map(item =>
            item.file ? (
              <FileRow
                file={item.file}
                item={item}
                key={keyOf(item)}
                onJump={onJump}
              />
            ) : item.url ? (
              <LinkRow
                item={item}
                key={keyOf(item)}
                onJump={onJump}
                url={item.url}
              />
            ) : null,
          )}
        </ul>
      )}
      <LoadMore query={query} />
    </div>
  );
};
