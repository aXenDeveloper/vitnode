// Stored logs can be arbitrarily large. Keep the original text instead of
// mounting a row for each line in a very long trace.
const MAX_LINES = 500;

/** One frame as the log prints it. */
export interface StackFrame {
  /** File, line and column, such as `/app/jobs.ts:11:4`. */
  location: string;
  /** Function name. Empty when the log has none. */
  name: string;
  /** Index of the log line the frame comes from. */
  sourceLine: number;
}

/** A frame in the reader's own files. */
export interface OwnStackStep extends StackFrame {
  column: number;
  /** File without protocol, host or query string. */
  file: string;
  line: number;
  /** `file` without the folders every own file shares. */
  path: string;
  /** How many times in a row the same frame appears. */
  repeats: number;
}

/** Neighbouring frames outside the reader's files. */
export interface LibraryStackStep {
  frames: StackFrame[];
  /** Package names, each once. */
  names: string[];
}

export type StackStep = LibraryStackStep | OwnStackStep;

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

const readLocation = (location: string) => {
  const column = location.lastIndexOf(":");
  const line = location.lastIndexOf(":", column - 1);

  return {
    column: Number(location.slice(column + 1)),
    file: location
      .slice(0, line)
      .replaceAll("\\", "/")
      .replace(/^file:\/\//, "")
      .replace(/^https?:\/\/[^/]+\//, "")
      .replace(/\?.*$/, ""),
    line: Number(location.slice(line + 1, column)),
  };
};

/** Everything but packages, the runtime itself and browser extensions. */
export const isOwnFile = (file: string) =>
  !/(?:^|\/)node_modules\/|^(?:node|bun|native|internal)[:/]|^[a-z-]+-extension:/i.test(
    file,
  );

const libraryName = (file: string) => {
  const inPackage = file.lastIndexOf("node_modules/");
  if (inPackage !== -1) {
    const [scope = "", name = ""] = file.slice(inPackage + 13).split("/");

    return scope.startsWith("@") ? `${scope}/${name}` : scope;
  }
  if (/^(?:node|internal)[:/]/.test(file)) return "Node.js";
  if (/^(?:bun|native)[:/]/.test(file)) return "Bun";

  return file.slice(file.lastIndexOf("/") + 1);
};

/** The folders all files share, up to and without a `src` folder. */
const sharedFolder = (files: string[]) => {
  const [first = "", ...rest] = new Set(files);
  if (!rest.length) return /^.*?\/(?=src\/)/.exec(first)?.[0] ?? "";
  const parts = first.split("/").slice(0, -1);
  let length = parts.length;
  for (const file of rest) {
    const other = file.split("/");
    let same = 0;
    while (same < length && other[same] === parts[same]) same++;
    length = same;
  }
  if (parts[length - 1] === "src") length--;

  return length ? `${parts.slice(0, length).join("/")}/` : "";
};

/**
 * Folds neighbouring library frames into one step and repeated own frames into
 * another, keeping the order of the calls.
 */
export const stackSteps = (
  frames: readonly StackFrame[],
  isOwn: (file: string) => boolean = isOwnFile,
): StackStep[] => {
  const read = frames.map(frame => ({
    ...frame,
    ...readLocation(frame.location),
  }));
  const own = new Set(read.filter(({ file }) => isOwn(file)));
  const shared = sharedFolder([...own].map(({ file }) => file));
  const steps: StackStep[] = [];

  for (const frame of read) {
    const last = steps.at(-1);
    if (own.has(frame)) {
      if (
        last &&
        "file" in last &&
        last.location === frame.location &&
        last.name === frame.name
      ) {
        last.repeats++;
      } else {
        steps.push({
          ...frame,
          path: frame.file.slice(shared.length),
          repeats: 1,
        });
      }
      continue;
    }

    const name = libraryName(frame.file);
    if (last && "frames" in last) {
      last.frames.push(frame);
      if (!last.names.includes(name)) last.names.push(name);
    } else {
      steps.push({ frames: [frame], names: [name] });
    }
  }

  return steps;
};
