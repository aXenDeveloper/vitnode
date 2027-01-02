import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * What the agent itself typed in one turn: characters and lines it sent to
 * Write and Edit. Shell heredocs are counted from the command text.
 */
export const countAuthored = (app, logs, turn) => {
  let characters = 0;
  let lines = 0;
  const files = new Set();
  const add = (text, file) => {
    characters += text.length;
    lines += text.split("\n").length;
    if (file) files.add(file);
  };

  for (const line of readFileSync(join(logs, `${turn}.jsonl`), "utf8").split(
    "\n",
  )) {
    if (!line.trim()) continue;
    const event = JSON.parse(line);
    if (event.type !== "assistant") continue;
    for (const block of event.message.content) {
      if (block.type !== "tool_use") continue;
      const { input, name } = block;
      if (name === "Write") add(input.content ?? "", input.file_path);
      if (name === "Edit") add(input.new_string ?? "", input.file_path);
      if (name === "Bash" && /<<-?\s*['"]?\w+/.test(input.command ?? "")) {
        add(input.command);
      }
    }
  }

  return { characters, files: files.size, lines };
};
