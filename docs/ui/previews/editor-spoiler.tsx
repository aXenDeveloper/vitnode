import { EditorContent } from "@vitnode/core/components/ui/editor-content";

const POST = [
  "<p>Finished the campaign last night. The ending surprised me:</p>",
  '<details class="tiptap-spoiler"><summary>Spoiler</summary><div>',
  "<p>The lighthouse keeper is the narrator. Every letter you collect is one he wrote to himself.</p>",
  "</div></details>",
].join("");

export default function EditorSpoilerExample() {
  return (
    <div className="not-prose w-full">
      <EditorContent content={POST} />
    </div>
  );
}
