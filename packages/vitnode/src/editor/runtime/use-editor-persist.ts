import { useCallback } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { VisualEditorAdapter } from "../adapter/types";
import type {
  VisualEditorContextValue,
  VisualEditorSaveStatus,
} from "../context";
import type { VisualEditorSnapshot, VisualEditorState } from "../state/types";

import { isSaveConflict, saveRefusalOf } from "../adapter/refusal";
import { buildInvalidSnapshot, buildSaveInput } from "../adapter/save-input";

/** Saves the draft and says how it went; resolves to whether it was saved. */
export const useEditorPersist = ({
  adapter,
  dispatch,
  setSaveStatus,
  state,
  unsafe,
}: {
  adapter: undefined | VisualEditorAdapter;
  dispatch: VisualEditorContextValue["dispatch"];
  setSaveStatus: (status: VisualEditorSaveStatus) => void;
  state: VisualEditorState;
  unsafe: readonly string[];
}): (() => Promise<boolean>) => {
  const t = useTranslations("core.editor");

  return useCallback(async (): Promise<boolean> => {
    if (!adapter) {
      toast.error(t("no_adapter.title"), {
        description: t("no_adapter.desc"),
      });

      return false;
    }

    if (unsafe.length > 0) {
      toast.error(t("unsafe.title"), { description: t("unsafe.desc") });

      return false;
    }

    const input = buildSaveInput(state);
    const invalid = buildInvalidSnapshot(state);
    setSaveStatus("saving");

    let canonical: undefined | VisualEditorSnapshot;

    try {
      canonical = (await adapter.save(input))?.zones;
    } catch (cause) {
      const refusal = saveRefusalOf(cause);
      const conflict = isSaveConflict(cause);

      setSaveStatus("error");
      toast.error(
        conflict
          ? t("save_conflict.title")
          : refusal === undefined
            ? t("save_error.title")
            : t("save_refused.title"),
        {
          description: conflict
            ? t("save_conflict.desc")
            : (refusal ?? t("save_error.desc")),
        },
      );

      return false;
    }

    dispatch({ canonical, invalid, snapshot: input.zones, type: "saved" });
    setSaveStatus("saved");
    toast.success(t("saved_toast.title"), {
      description: t("saved_toast.desc"),
    });

    return true;
  }, [adapter, dispatch, setSaveStatus, state, t, unsafe]);
};
