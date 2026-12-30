import { DownloadSimpleIcon, ImageBrokenIcon } from "@phosphor-icons/react/ssr";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentFileIcon,
  AttachmentMedia,
  AttachmentTitle,
} from "@vitnode/core/components/ui/attachment";
import {
  LightboxGroup,
  LightboxImage,
} from "@vitnode/core/components/ui/lightbox";
import { useTranslations } from "use-intl";

import type { ChatFile } from "@/contract/messages";

import { chatFileUrl } from "@/client/api";

import { useFileSize } from "./use-file-size";

const MAX_WIDTH = 264;
const MAX_HEIGHT = 320;
const MIN_SIDE = 48;
/** For an image whose size is unknown, so its place is still reserved. */
const FALLBACK = { height: 198, width: MAX_WIDTH };

const fit = ({ height, width }: ChatFile) => {
  if (!width || !height) return FALLBACK;
  const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);

  return {
    height: Math.max(MIN_SIDE, Math.round(height * scale)),
    width: Math.max(MIN_SIDE, Math.round(width * scale)),
  };
};

const ImageFile = ({ file }: { file: ChatFile }) => {
  const size = fit(file);

  return (
    <div
      className="bg-muted max-w-full overflow-hidden rounded-xl [&_img]:size-full [&_img]:object-cover"
      style={{
        aspectRatio: `${size.width} / ${size.height}`,
        width: size.width,
      }}
    >
      <LightboxImage
        alt={file.name}
        className="size-full"
        height={size.height}
        src={chatFileUrl(file.id)}
        width={size.width}
      />
    </div>
  );
};

const UnavailableFile = ({ file }: { file: ChatFile }) => {
  const t = useTranslations("@vitnode/chats.thread");

  return (
    <Attachment size="sm" state="idle">
      <AttachmentMedia>
        <ImageBrokenIcon aria-hidden weight="duotone" />
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{file.name}</AttachmentTitle>
        <AttachmentDescription>{t("file.unavailable")}</AttachmentDescription>
      </AttachmentContent>
    </Attachment>
  );
};

const DocumentFile = ({ file }: { file: ChatFile }) => {
  const t = useTranslations("@vitnode/chats.thread");
  const formatSize = useFileSize();

  return (
    <Attachment className="w-64" size="sm">
      <AttachmentMedia>
        <AttachmentFileIcon name={file.name} />
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{file.name}</AttachmentTitle>
        <AttachmentDescription>{formatSize(file.size)}</AttachmentDescription>
      </AttachmentContent>
      <AttachmentActions className="pe-1.5">
        <AttachmentAction
          aria-label={t("file.download", { name: file.name })}
          nativeButton={false}
          render={
            <a
              download={file.name}
              href={chatFileUrl(file.id, { download: true })}
            />
          }
        >
          <DownloadSimpleIcon aria-hidden weight="duotone" />
        </AttachmentAction>
      </AttachmentActions>
    </Attachment>
  );
};

/** A message's files: images with their space reserved, everything else as a card. */
export const MessageFiles = ({ files }: { files: readonly ChatFile[] }) => {
  if (files.length === 0) return null;

  return (
    <LightboxGroup>
      <div className="flex max-w-full min-w-0 flex-wrap items-start gap-1.5 group-data-[align=end]/message:justify-end">
        {files.map(file =>
          !file.available ? (
            <UnavailableFile file={file} key={file.id} />
          ) : file.kind === "image" ? (
            <ImageFile file={file} key={file.id} />
          ) : (
            <DocumentFile file={file} key={file.id} />
          ),
        )}
      </div>
    </LightboxGroup>
  );
};
