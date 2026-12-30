import type { SuggestionOptions } from "@tiptap/suggestion";

import { ReactRenderer } from "@tiptap/react";
import {
  mountSuggestionPopup,
  SUGGESTION_POPUP_WRAPPER_CLASS,
  type SuggestionListRef,
} from "@vitnode/core/components/tiptap/suggestion-popup";

export interface SuggestionPopupProps<Item, Selected> {
  command: (selected: Selected) => void;
  isLoading: boolean;
  items: Item[];
  query: string;
  ref?: React.Ref<SuggestionListRef>;
  textbox: HTMLElement;
}

/** Shows `List` at the caret while a suggestion is typed, and hands it the arrow keys. */
export const renderSuggestion =
  <Item, Selected>(
    List: React.ComponentType<SuggestionPopupProps<Item, Selected>>,
  ): NonNullable<SuggestionOptions<Item, Selected>["render"]> =>
  () => {
    let component: null | ReactRenderer<
      SuggestionListRef,
      SuggestionPopupProps<Item, Selected>
    > = null;
    let unmount: (() => void) | null = null;

    return {
      onExit: () => {
        unmount?.();
        unmount = null;
        component?.destroy();
        component = null;
      },
      onKeyDown: props => component?.ref?.onKeyDown(props) ?? false,
      onStart: props => {
        component = new ReactRenderer(List, {
          className: SUGGESTION_POPUP_WRAPPER_CLASS,
          editor: props.editor,
          props: {
            command: props.command,
            isLoading: props.loading,
            items: props.items,
            query: props.query,
            textbox: props.editor.view.dom,
          },
        });
        // Until it is placed it would sit at the end of the page, and showing the
        // active option would scroll the page down to it.
        Object.assign(component.element.style, {
          left: "0",
          position: "fixed",
          top: "0",
        });
        unmount = mountSuggestionPopup(props.mount, component.element);
      },
      onUpdate: props => {
        component?.updateProps({
          command: props.command,
          isLoading: props.loading,
          items: props.items,
          query: props.query,
          textbox: props.editor.view.dom,
        });
      },
    };
  };
