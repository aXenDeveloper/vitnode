import { FileIcon } from "@phosphor-icons/react/ssr";
import React from "react";

export const FilePreview = ({
  mimeType,
  name,
  url,
}: {
  mimeType: null | string;
  name: string;
  url: null | string;
}) => {
  const [failedUrl, setFailedUrl] = React.useState<null | string>(null);
  const isImage =
    !!url && url !== failedUrl && (mimeType?.startsWith("image/") ?? false);

  if (!isImage) {
    return (
      <div className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-md">
        <FileIcon aria-hidden className="size-4" weight="duotone" />
      </div>
    );
  }

  return (
    <img
      alt={name}
      className="bg-muted size-10 rounded-md object-cover"
      height={40}
      loading="lazy"
      onError={() => setFailedUrl(url)}
      src={url}
      width={40}
    />
  );
};
