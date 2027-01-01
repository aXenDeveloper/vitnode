import { BookmarkSimpleIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { useState } from "react";
import { useTranslations } from "use-intl";

import type { PrefixLabel } from "@/content/prefix";

import type { PrefixChoices } from "./prefix-queries";

import { PrefixSelect } from "./topic-prefix";

const PrefixForm = ({
  choices,
  current,
  onSave,
}: {
  choices: PrefixChoices;
  current: null | PrefixLabel;
  onSave: (prefix: null | PrefixLabel) => Promise<void>;
}) => {
  const t = useTranslations("@vitnode/forum.topics.prefix");
  const [prefix, setPrefix] = useState(current);
  const [isSaving, setIsSaving] = useState(false);

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={event => {
        event.preventDefault();
        // The dialog's portal still bubbles to a form around its trigger.
        event.stopPropagation();
        setIsSaving(true);
        void onSave(prefix).finally(() => {
          setIsSaving(false);
        });
      }}
    >
      <PrefixSelect
        className="w-full"
        label={t("label")}
        none={t(choices.required ? "choose" : "none")}
        onChange={setPrefix}
        options={choices.usable}
        value={prefix}
      />
      <DialogFooter>
        <DialogClose
          render={
            <Button disabled={isSaving} type="button" variant="ghost">
              {t("cancel")}
            </Button>
          }
        />
        <Button
          disabled={choices.required && prefix === null}
          isLoading={isSaving}
          type="submit"
        >
          <BookmarkSimpleIcon aria-hidden weight="duotone" />
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
};

/** Sets or removes the prefix of one topic, or of `count` selected ones. */
export const TopicPrefixDialog = ({
  count,
  onOpenChange,
  open,
  title,
  ...form
}: {
  choices: PrefixChoices;
  count?: number;
  current: null | PrefixLabel;
  onOpenChange: (open: boolean) => void;
  /** Resolves once it is saved, or told the moderator why not. */
  onSave: (prefix: null | PrefixLabel) => Promise<void>;
  open: boolean;
  title?: string;
}) => {
  const t = useTranslations("@vitnode/forum.topics.prefix");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="text-pretty wrap-anywhere">
            {count === undefined
              ? t("desc", { title: title ?? "" })
              : t("bulk_desc", { count })}
          </DialogDescription>
        </DialogHeader>
        <PrefixForm {...form} />
      </DialogContent>
    </Dialog>
  );
};
