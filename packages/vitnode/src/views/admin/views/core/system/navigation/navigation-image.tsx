import { TrashIcon } from "@phosphor-icons/react/ssr";
import { fileAcceptAttribute } from "@vitnode/api/lib/file-constraints";
import { SITE_NAVIGATION_IMAGE } from "@vitnode/api/lib/site-navigation";
import { useTranslations } from "use-intl";

import {
  FileDropzone,
  FileError,
  FilePickerPrompt,
} from "@/components/form/fields/file-shared";
import { useFileUpload } from "@/components/form/fields/use-file-upload";
import { AlertReveal } from "@/components/ui/alert-reveal";
import { Button } from "@/components/ui/button";
import { useFormPendingUpload } from "@/components/ui/form";
import { AdminRequestError } from "@/views/admin/admin-request";

import { uploadAdminNavigationImage } from "./navigation-query";

const NavigationImage = ({
  image,
  onChange,
}: {
  image: string;
  onChange: (image?: string) => void;
}) => {
  const t = useTranslations("admin.system.navigation.layout");
  const { cancel, errorMessage, pick, progress, reset, upload } = useFileUpload(
    {
      constraints: SITE_NAVIGATION_IMAGE,
      onUpload: uploadAdminNavigationImage,
      onStored: stored => onChange(stored.url),
    },
  );
  useFormPendingUpload(upload.isPending);

  const refused =
    upload.error instanceof AdminRequestError && upload.error.status === 400;

  return (
    <>
      <FileDropzone
        accept={fileAcceptAttribute(SITE_NAVIGATION_IMAGE)}
        compact
        constraints={SITE_NAVIGATION_IMAGE}
        onCancel={cancel}
        onPick={files => pick(files[0])}
        pending={upload.isPending}
        pendingFile={upload.variables}
        progress={progress}
        promptLabel={image ? t("replace_image") : <FilePickerPrompt />}
        state={upload.isPending ? "uploading" : errorMessage ? "error" : "idle"}
      />
      <AlertReveal>
        {errorMessage && (
          <FileError>{refused ? t("upload_error") : errorMessage}</FileError>
        )}
      </AlertReveal>
      <AlertReveal>
        {image && (
          <Button
            className="w-fit pointer-coarse:min-h-11"
            disabled={upload.isPending}
            onClick={() => {
              reset();
              onChange();
            }}
            size="sm"
            type="button"
            variant="outline"
          >
            <TrashIcon aria-hidden weight="duotone" />
            {t("remove_image")}
          </Button>
        )}
      </AlertReveal>
    </>
  );
};

export default NavigationImage;
