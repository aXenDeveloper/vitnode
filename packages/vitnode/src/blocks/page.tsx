import type {
  AnyEditablePageDefinition,
  EditablePageLayoutPayload,
  EditablePageZone,
} from "@vitnode/api/content/editor/types";
import type { ReactElement, ReactNode } from "react";

import { editablePageZone } from "@vitnode/api/content/editor/define";
import { ContentEngineError } from "@vitnode/api/content/errors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  VisualEditorAdapter,
  VisualEditorSaveInput,
} from "../editor/adapter/types";
import type {
  EditablePageContextValue,
  EditablePageZoneResolution,
} from "./page-context";
import type { EditablePageZones } from "./page-layout";

import { ContentEditorRuntime } from "./edit";
import { useEditWidgets } from "./edit-widgets-context";
import { EditablePageContext } from "./page-context";
import { adoptedZones, layoutKey, layoutZones } from "./page-layout";

export interface EditablePageProps {
  /** Where **Save** goes, e.g. one from `createContentEditorAdapter`. */
  adapter?: VisualEditorAdapter;
  /**
   * Offers **Edit widgets** in the user menu and lets the editor open. May
   * change after the page has rendered without remounting `children`.
   * UI only - the save route checks the page's permission again.
   */
  canEdit?: boolean;
  children: ReactNode;
  /** The effective layout from the page-layout API; zones it lacks fall back to the declared defaults. */
  layout?: EditablePageLayoutPayload | null;
  /** Called by **Finish editing**, after the unsaved-changes prompt. */
  onExit?: () => void;
  /** Open in edit mode on arrival (`?edit=true`). Ignored unless `canEdit`. */
  openEditing?: boolean;
  /** The page from `defineEditablePage`. */
  page: AnyEditablePageDefinition;
}

/**
 * Wraps the `ContentZone`s of a page declared with `defineEditablePage`, so
 * they render the stored layout and can be rearranged in the Visual Editor.
 * After a save it adopts the canonical zones the server returned.
 *
 * @throws {ContentEngineError} When `layout` belongs to a different page id.
 */
export const EditablePage = ({
  adapter,
  canEdit,
  children,
  layout,
  onExit,
  openEditing,
  page,
}: EditablePageProps): ReactElement => {
  const [zones, setZones] = useState<EditablePageZones>(() =>
    layoutZones(layout),
  );
  const [seed, setSeed] = useState(() => layoutKey(layout));
  const key = layoutKey(layout);

  if (seed !== key) {
    setSeed(key);
    setZones(layoutZones(layout));
  }

  const adopt = useCallback(
    (
      input: VisualEditorSaveInput,
      canonical: EditablePageZones | undefined,
    ) => {
      const adopted = adoptedZones(input, canonical);

      if (Object.keys(adopted).length === 0) return;

      setZones(current => ({ ...current, ...adopted }));
    },
    [],
  );

  const saving = useMemo<undefined | VisualEditorAdapter>(
    () =>
      adapter && {
        save: async input => {
          const result = await adapter.save(input);

          adopt(input, result?.zones);

          return result;
        },
      },
    [adapter, adopt],
  );

  const value = useMemo<EditablePageContextValue>(() => {
    const resolution = (
      zone: EditablePageZone,
      zoneId: string,
    ): EditablePageZoneResolution => ({
      allowedBlocks: zone.allowed,
      blocks: Object.hasOwn(zones, zoneId) ? zones[zoneId] : zone.default,
      max: zone.max,
      min: zone.min,
    });

    return {
      lookupZone: zoneId =>
        Object.hasOwn(page.zones, zoneId)
          ? resolution(page.zones[zoneId], zoneId)
          : undefined,
      pageId: page.id,
      resolveZone: zoneId => resolution(editablePageZone(page, zoneId), zoneId),
    };
  }, [page, zones]);

  const control = useEditWidgets();
  const { publish, release, start, stop } = control ?? {};
  const offer = useMemo(
    () => ({ canEdit: canEdit === true, pageId: page.id }),
    [canEdit, page.id],
  );

  useEffect(() => {
    if (!publish || !release) return;

    publish(offer);

    return () => {
      release(offer.pageId);
    };
  }, [offer, publish, release]);

  const openedRef = useRef(false);

  useEffect(() => {
    if (openedRef.current) return;
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler
    if (!start || !offer.canEdit || openEditing !== true) return;

    openedRef.current = true;
    start(offer.pageId);
  }, [offer.canEdit, offer.pageId, openEditing, start]);

  const editing =
    control?.editing === true && control.offer?.pageId === page.id;

  const exit = useCallback(() => {
    stop?.();
    onExit?.();
  }, [onExit, stop]);

  if (layout && layout.pageId !== page.id) {
    throw new ContentEngineError(
      `This layout belongs to the page ${JSON.stringify(layout.pageId)}, which is not ${JSON.stringify(page.id)}. Rendering one page's blocks under another page's zones would save them onto the wrong page, so it is refused.`,
      { contentTypeId: page.id },
    );
  }

  return (
    <EditablePageContext value={value}>
      {/* Always mounted, and inert until enabled: `canEdit` can turn true after
          hydration, and adding a wrapper then would remount the whole page. */}
      <ContentEditorRuntime
        adapter={saving}
        enabled={canEdit === true && editing}
        onExit={exit}
      >
        {children}
      </ContentEditorRuntime>
    </EditablePageContext>
  );
};

export type {
  EditablePageContextValue,
  EditablePageZoneResolution,
} from "./page-context";
export type { EditablePageZones } from "./page-layout";
