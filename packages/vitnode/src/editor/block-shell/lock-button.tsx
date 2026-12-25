import { LockIcon, LockOpenIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import type { EditorNodeRef } from "../state/types";

import { ActionSwapIcon } from "../../components/ui/action-swap";
import { useVisualEditorActions } from "../context";
import { EditorIconButton } from "../icon-button";

export const BlockLockButton = ({
  locked,
  name,
  target,
}: {
  locked: boolean;
  name: string;
  target: EditorNodeRef;
}) => {
  const { dispatch } = useVisualEditorActions();
  const t = useTranslations("core.editor");
  const action = locked ? "unlock" : "lock";
  return (
    <EditorIconButton
      aria-pressed={locked}
      className="aria-pressed:text-primary"
      label={t(action, { name })}
      onClick={() => dispatch({ type: "toggle-lock", ref: target })}
    >
      <ActionSwapIcon value={action}>
        {locked ? (
          <LockIcon aria-hidden weight="duotone" />
        ) : (
          <LockOpenIcon aria-hidden weight="duotone" />
        )}
      </ActionSwapIcon>
    </EditorIconButton>
  );
};
