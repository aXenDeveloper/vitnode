// Stored logs can be arbitrarily large. Keep the original text instead of
// mounting a row for each line in a very long trace.
const MAX_LINES = 500;

interface StackFrame {
  location: string;
  name: string;
  sourceLine: number;
}

const parseFrame = (text: string, sourceLine: number): StackFrame | null => {
  const line = text.trim();
  const v8 = line.startsWith("at ");
  const separator = v8 ? line.indexOf(" (") : line.indexOf("@");
  const named = v8 && separator > 3 && line.endsWith(")");

  if (!v8 && separator === -1) return null;

  let location: string;
  let name: string;
  if (named) {
    name = line.slice(3, separator);
    location = line.slice(separator + 2, -1);
  } else if (v8) {
    name = "";
    location = line.slice(3);
  } else {
    name = line.slice(0, separator);
    location = line.slice(separator + 1);
    if (/\s/.test(name) || !location.includes("/")) return null;
  }

  if (!/^.+:\d+:\d+$/.test(location)) return null;

  return { location, name, sourceLine };
};

/** Reads V8 and browser frames without resolving paths or loading source files. */
export const parseStackTrace = (value: string) => {
  const lines = value.split(/\r?\n/, MAX_LINES + 1);
  if (lines.length > MAX_LINES) return null;

  const frames = lines.flatMap((line, index) => parseFrame(line, index) ?? []);
  const first = frames[0];
  if (!first) return null;

  return {
    frames,
    message: lines.slice(0, first.sourceLine).join("\n").trim(),
  };
};
