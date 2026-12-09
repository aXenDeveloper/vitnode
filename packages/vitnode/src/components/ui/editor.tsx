import React from "react";

import type * as TipTapModule from "@/components/tiptap/tiptap-editor";
import type { TipTapEditorProps } from "@/components/tiptap/tiptap-editor";

import { EditorSkeleton } from "@/components/tiptap/editor-skeleton";
import { trackPromise } from "@/lib/track-promise";

let tipTapModule: React.ReactPromise<typeof TipTapModule> | undefined;

const loadTipTap = () =>
  (tipTapModule ??= trackPromise(import("@/components/tiptap/tiptap-editor")));

/**
 * Starts loading the editor's code. Once it has loaded, every `Editor`
 * renders right away, without the skeleton. Resolves when it is ready.
 */
export const preloadEditor = async (): Promise<void> => {
  await loadTipTap();
};

const TipTapEditor = (props: TipTapEditorProps) => {
  const { TipTapEditor: Loaded } = React.use(loadTipTap());

  return <Loaded {...props} />;
};

const subscribeNever = () => () => {};
const getIsHydrated = () => true;
const getIsHydratedOnServer = () => false;

/**
 * The Tiptap rich-text editor, loaded lazily and only in the browser; a
 * skeleton shows during SSR and while it loads.
 */
export const Editor = (props: TipTapEditorProps) => {
  const isHydrated = React.useSyncExternalStore(
    subscribeNever,
    getIsHydrated,
    getIsHydratedOnServer,
  );

  if (!isHydrated) return <EditorSkeleton className={props.className} />;

  return (
    <React.Suspense fallback={<EditorSkeleton className={props.className} />}>
      <TipTapEditor {...props} />
    </React.Suspense>
  );
};
