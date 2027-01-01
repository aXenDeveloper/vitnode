import { GitMergeIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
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
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useAdminIdentity } from "@vitnode/core/tanstack/admin";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { PrefixLabel } from "@/content/prefix";

import { prefixName } from "@/content/prefix";

import type { AdminPrefix } from "./prefixes-api";

import { PrefixSelect } from "../topic-prefix";
import { mergePrefix, prefixChoicesQueryOptions } from "./prefixes-api";

/** Picks the prefix that takes over this one's topics, forums and links. */
export const PrefixMergeDialog = ({
  onMerged,
  onOpenChange,
  open,
  source,
}: {
  onMerged: () => Promise<void>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  source: AdminPrefix;
}) => {
  const t = useTranslations("@vitnode/forum.admin.prefixes.merge");
  const locale = useLocale();
  const choices = useQuery(prefixChoicesQueryOptions(useAdminIdentity()));
  const [target, setTarget] = React.useState<null | PrefixLabel>(null);
  const [isMerging, setIsMerging] = React.useState(false);
  const name = prefixName(source, locale);

  const merge = async () => {
    if (!target) return;
    setIsMerging(true);
    const result = await mergePrefix(source.id, target.id);
    setIsMerging(false);
    if ("error" in result) {
      if (!result.error.cancelled) {
        toast.error(t("error"), { description: t("error_desc") });
      }

      return;
    }
    toast.success(t("success"), {
      description: t("success_desc", {
        source: name,
        target: prefixName(target, locale),
      }),
    });
    await onMerged();
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title", { name })}</DialogTitle>
          <DialogDescription className="text-pretty">
            {t("desc", { count: source.topics })}
          </DialogDescription>
        </DialogHeader>
        {choices.isPending ? (
          <Skeleton className="h-10" />
        ) : (
          <PrefixSelect
            className="w-full"
            label={t("label")}
            none={t("choose")}
            onChange={setTarget}
            options={(choices.data ?? []).filter(
              prefix => prefix.id !== source.id,
            )}
            value={target}
          />
        )}
        <DialogFooter>
          <DialogClose
            render={
              <Button disabled={isMerging} type="button" variant="ghost">
                {t("cancel")}
              </Button>
            }
          />
          <Button
            disabled={!target}
            isLoading={isMerging}
            onClick={() => void merge()}
            type="button"
          >
            <GitMergeIcon aria-hidden weight="duotone" />
            {t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
