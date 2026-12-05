import { youtubeVideoIdOf } from "@vitnode/api/content/rich-text";
import { useTranslations } from "use-intl";
import z from "zod";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { useDialog } from "@/components/ui/dialog";

import { useToolbarEditor } from "../../use-toolbar-editor";

export const YoutubeForm = () => {
  const t = useTranslations("core.global.editor.youtube");
  const { editor } = useToolbarEditor();
  const { setOpen } = useDialog();
  const formSchema = z.object({
    src: z
      .string()
      .trim()
      .refine(value => youtubeVideoIdOf(value) !== null, {
        message: t("src.invalid"),
      }),
  });

  return (
    <AutoForm
      fields={[
        {
          id: "src",
          component: props => (
            <AutoFormInput
              description={t("src.desc")}
              label={t("src.label")}
              placeholder="https://www.youtube.com/watch?v=…"
              type="url"
              {...props}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      mode="all"
      onSubmit={({ src }) => {
        editor.chain().focus().setYoutubeVideo({ src }).run();
        setOpen?.(false);
      }}
      submitButtonProps={{ children: t("submit") }}
    />
  );
};
