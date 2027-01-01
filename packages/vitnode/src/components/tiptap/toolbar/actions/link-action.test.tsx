import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Editor } from "@tiptap/react";
import { afterEach, describe, expect, it } from "vitest";

import { createTipTapExtensions } from "../../extension";
import { ToolbarEditorContext } from "../use-toolbar-editor";
import { LinkAction } from "./link-action";

const href = "https://vimeo.com/1234";
let editor: Editor;

afterEach(() => {
  cleanup();
  editor.destroy();
});

const openLink = async (content = "<p></p>") => {
  editor = new Editor({ extensions: createTipTapExtensions(), content });
  if (editor.getText()) editor.commands.selectAll();
  render(
    <ToolbarEditorContext value={{ editor }}>
      <LinkAction />
    </ToolbarEditorContext>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "core.global.editor.link.label" }),
  );
  return await screen.findByRole("textbox");
};

describe("LinkAction", () => {
  it.each(["link", "card", "embed"])(
    "inserts %s at the cursor without linking subsequent text",
    async mode => {
      const input = await openLink();
      fireEvent.change(input, { target: { value: href } });
      fireEvent.change(screen.getByRole("combobox"), {
        target: { value: mode },
      });
      fireEvent.click(
        screen.getByRole("button", { name: "core.global.editor.link.save" }),
      );
      act(() => {
        editor.commands.insertContent(" more");
      });
      const paragraph = editor.getJSON().content?.[0];
      expect(paragraph?.content).toMatchObject([
        {
          type: "text",
          text: href,
          marks: [
            {
              type: "link",
              attrs: { href, presentation: mode === "link" ? null : mode },
            },
          ],
        },
        { type: "text", text: " more" },
      ]);
      expect(paragraph?.content?.[1]?.marks).toBeUndefined();
    },
  );

  it("keeps the selected label and lets the author remove the link", async () => {
    const input = await openLink("<p>Video</p>");
    fireEvent.change(input, { target: { value: href } });
    fireEvent.click(
      screen.getByRole("button", { name: "core.global.editor.link.save" }),
    );
    expect(editor.getText()).toBe("Video");
    expect(editor.getAttributes("link").href).toBe(href);
    fireEvent.click(
      screen.getByRole("button", { name: "core.global.editor.link.label" }),
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "core.global.editor.link.remove",
      }),
    );
    expect(editor.getHTML()).toBe("<p>Video</p>");
  });
});
