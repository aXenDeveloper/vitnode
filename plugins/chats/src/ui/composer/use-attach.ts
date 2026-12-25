import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Capabilities } from "@/contract/conversations";
import type { ViewerProfile } from "@/contract/settings";

import { acceptFor, sortFiles } from "./file-rules";
import { addFiles, usePendingFiles } from "./uploads";

/** Attaching files to the next message of one conversation, from any source. */
export const useAttach = ({
  capabilities,
  conversationId,
  profile,
}: {
  capabilities: Capabilities;
  conversationId: null | number;
  profile: undefined | ViewerProfile;
}) => {
  const t = useTranslations("@vitnode/chats.composer.files");
  const files = usePendingFiles(conversationId);
  const canAttach =
    conversationId !== null &&
    !!profile &&
    capabilities.canUpload &&
    !capabilities.isTextOnly;
  const kinds = profile?.settings.fileKinds ?? [];
  const max = profile?.settings.maxFilesPerMessage ?? 0;

  const attach = (picked: readonly File[]) => {
    if (picked.length === 0) return;
    if (!canAttach) {
      toast.error(t("rejected"), { description: t("type") });

      return;
    }
    const { accepted, problems } = sortFiles(picked, {
      kinds,
      maxFileMb: capabilities.maxFileMb,
      room: Math.max(0, max - files.length),
    });
    if (accepted.length > 0) addFiles(conversationId, accepted);
    if (problems.length === 0) return;
    toast.error(t("rejected"), {
      description: problems
        .map(problem =>
          t(problem, {
            limit: problem === "too_many" ? max : capabilities.maxFileMb,
          }),
        )
        .join(" "),
    });
  };

  return { accept: acceptFor(kinds), attach, canAttach, files };
};

const hasFiles = (event: React.DragEvent) =>
  event.dataTransfer.types.includes("Files");

/** Makes a whole thread a place to drop files on. */
export const useFileDrop = (
  isEnabled: boolean,
  onFiles: (files: File[]) => void,
) => {
  const [isOver, setIsOver] = React.useState(false);

  return {
    dropProps: isEnabled
      ? {
          onDragLeave: (event: React.DragEvent<HTMLElement>) => {
            const next = event.relatedTarget;
            if (next instanceof Node && event.currentTarget.contains(next)) {
              return;
            }
            setIsOver(false);
          },
          onDragOver: (event: React.DragEvent<HTMLElement>) => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            setIsOver(true);
          },
          onDrop: (event: React.DragEvent<HTMLElement>) => {
            setIsOver(false);
            // The editor has already taken a drop on its own text.
            if (event.defaultPrevented || !hasFiles(event)) return;
            event.preventDefault();
            onFiles([...event.dataTransfer.files]);
          },
        }
      : {},
    isOver: isEnabled && isOver,
  };
};
