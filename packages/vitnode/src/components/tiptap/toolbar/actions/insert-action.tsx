import {
  CaretDownIcon,
  FilmStripIcon,
  FolderOpenIcon,
  ImageIcon,
  PaperclipIcon,
  PlayCircleIcon,
  PlusIcon,
  WaveformIcon,
} from "@phosphor-icons/react/ssr";
import {
  EDITOR_ATTACHMENT_ACCEPT,
  EDITOR_VIDEO_ACCEPT,
} from "@vitnode/api/lib/shared/editor-uploads";
import React from "react";
import { useTranslations } from "use-intl";

import { LazyMediaPicker } from "@/components/media-upload/picker-lazy";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { BLOCK_COMMANDS } from "../../block-commands";
import {
  insertEditorFiles,
  insertReusedEditorUploads,
  uploadedNodeAttrs,
} from "../../uploads/flow";
import { editorLibraryFile } from "../../uploads/library";
import { useEditorUploadRuntime } from "../../uploads/runtime";
import { useToolbarEditor } from "../use-toolbar-editor";
import { AudioDialog } from "./audio-action";
import { ImageDialog } from "./image-action";
import { YoutubeDialog } from "./youtube-action";

const INSERT_COMMANDS = BLOCK_COMMANDS.filter(
  command => command.group === "insert" || command.id === "quote",
);

export const InsertAction = () => {
  const t = useTranslations("core.global.editor");
  const { editor } = useToolbarEditor();
  const [isAudioOpen, setIsAudioOpen] = React.useState(false);
  const [isImageOpen, setIsImageOpen] = React.useState(false);
  const [isYoutubeOpen, setIsYoutubeOpen] = React.useState(false);
  const uploadRuntime = useEditorUploadRuntime();
  const tFile = useTranslations("core.global.file");
  const [libraryOpen, setLibraryOpen] = React.useState(false);
  const attachmentInputRef = React.useRef<HTMLInputElement>(null);
  const videoInputRef = React.useRef<HTMLInputElement>(null);
  const canUploadImages = uploadRuntime?.kinds.has("image");
  const canUploadVideos = uploadRuntime?.kinds.has("video");
  const canUploadFiles = uploadRuntime?.kinds.has("attachment");

  return (
    <>
      <DropdownMenu>
        <TooltipWithContent text={t("insert.label")}>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label={t("insert.label")}
                className="gap-0.5"
                size="sm"
                variant="ghost"
              />
            }
          >
            <PlusIcon aria-hidden />
            <CaretDownIcon aria-hidden className="text-muted-foreground" />
          </DropdownMenuTrigger>
        </TooltipWithContent>

        <DropdownMenuContent align="end" className="min-w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("insert.label")}</DropdownMenuLabel>
            {INSERT_COMMANDS.map(command => (
              <DropdownMenuItem
                key={command.id}
                onClick={() => command.run(editor)}
              >
                {command.icon}
                <span className="flex min-w-0 flex-col">
                  <span>{t(`blocks.${command.id}.title`)}</span>
                  <span className="text-muted-foreground text-xs">
                    {t(`blocks.${command.id}.hint`)}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
            {uploadRuntime && (
              <DropdownMenuItem onClick={() => setLibraryOpen(true)}>
                <FolderOpenIcon aria-hidden weight="duotone" />
                {tFile("library")}
              </DropdownMenuItem>
            )}
            {canUploadImages && (
              <DropdownMenuItem onClick={() => setIsImageOpen(true)}>
                <ImageIcon aria-hidden weight="duotone" />
                <span className="flex min-w-0 flex-col">
                  <span>{t("image.label")}</span>
                  <span className="text-muted-foreground text-xs">
                    {t("image.hint")}
                  </span>
                </span>
              </DropdownMenuItem>
            )}
            {canUploadVideos && (
              <DropdownMenuItem onClick={() => videoInputRef.current?.click()}>
                <FilmStripIcon aria-hidden weight="duotone" />
                <span className="flex min-w-0 flex-col">
                  <span>{t("video.label")}</span>
                  <span className="text-muted-foreground text-xs">
                    {t("video.hint")}
                  </span>
                </span>
              </DropdownMenuItem>
            )}
            {canUploadFiles && (
              <DropdownMenuItem
                onClick={() => attachmentInputRef.current?.click()}
              >
                <PaperclipIcon aria-hidden />
                <span className="flex min-w-0 flex-col">
                  <span>{t("attachment.label")}</span>
                  <span className="text-muted-foreground text-xs">
                    {t("attachment.hint")}
                  </span>
                </span>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => setIsAudioOpen(true)}>
              <WaveformIcon aria-hidden />
              <span className="flex min-w-0 flex-col">
                <span>{t("audio.label")}</span>
                <span className="text-muted-foreground text-xs">
                  {t("audio.hint")}
                </span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setIsYoutubeOpen(true)}>
              <PlayCircleIcon aria-hidden weight="duotone" />
              <span className="flex min-w-0 flex-col">
                <span>{t("youtube.label")}</span>
                <span className="text-muted-foreground text-xs">
                  {t("youtube.hint")}
                </span>
              </span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <p className="text-muted-foreground px-2 py-1.5 text-xs leading-relaxed">
            {t.rich("insert.tip", {
              key: chunks => <Kbd>{chunks}</Kbd>,
            })}
          </p>
        </DropdownMenuContent>
      </DropdownMenu>

      {uploadRuntime && libraryOpen && (
        <React.Suspense fallback={null}>
          <LazyMediaPicker
            accepts={file =>
              editorLibraryFile(file, uploadRuntime.kinds) !== null
            }
            admin={uploadRuntime.admin}
            contentTypeId={uploadRuntime.contentTypeId}
            multiple
            onOpenChange={setLibraryOpen}
            onSelect={files => {
              if (editor.isDestroyed || !editor.isEditable) return;
              const nodes = files.flatMap(file => {
                const stored = editorLibraryFile(file, uploadRuntime.kinds);
                return stored
                  ? [{ attrs: uploadedNodeAttrs(stored), type: stored.kind }]
                  : [];
              });
              insertReusedEditorUploads(editor, nodes);
              setLibraryOpen(false);
            }}
            open={libraryOpen}
            purpose="editor"
          />
        </React.Suspense>
      )}
      <AudioDialog onOpenChange={setIsAudioOpen} open={isAudioOpen} />
      <YoutubeDialog onOpenChange={setIsYoutubeOpen} open={isYoutubeOpen} />
      {canUploadImages && (
        <ImageDialog onOpenChange={setIsImageOpen} open={isImageOpen} />
      )}
      {uploadRuntime && canUploadVideos && (
        <input
          accept={EDITOR_VIDEO_ACCEPT}
          aria-hidden="true"
          className="sr-only"
          multiple
          onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            insertEditorFiles(editor, uploadRuntime, files);
          }}
          ref={videoInputRef}
          tabIndex={-1}
          type="file"
        />
      )}
      {uploadRuntime && canUploadFiles && (
        <input
          accept={EDITOR_ATTACHMENT_ACCEPT}
          aria-hidden="true"
          className="sr-only"
          multiple
          onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            insertEditorFiles(editor, uploadRuntime, files);
          }}
          ref={attachmentInputRef}
          tabIndex={-1}
          type="file"
        />
      )}
    </>
  );
};
