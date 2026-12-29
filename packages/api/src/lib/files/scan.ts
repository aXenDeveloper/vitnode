import { HTTPException } from "hono/http-exception";

export interface FileScanner {
  /** A public label. Stored with clean files and visible in file metadata. */
  name: string;
  /** Scan the original bytes. Throw for incomplete scans or engine errors. */
  scan: (args: {
    body: Uint8Array;
    signal: AbortSignal;
  }) => Promise<"clean" | "infected">;
  /** Deadline for the entire scan, including connection setup. */
  timeoutMs?: number;
}

const unavailable = () =>
  new HTTPException(503, {
    message: "The upload could not be scanned. Please try again later.",
  });

/** Only an explicit clean verdict permits the upload to proceed. */
export const scanUpload = async (scanner: FileScanner, body: Uint8Array) => {
  const timeoutMs = scanner.timeoutMs ?? 15_000;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 300_000 ||
    !scanner.name.trim() ||
    scanner.name.length > 80
  )
    throw unavailable();

  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let verdict: "clean" | "infected";
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(unavailable());
      }, timeoutMs);
    });
    verdict = await Promise.race([deadline, scanner.scan({ body, signal })]);
  } catch {
    // Don't expose the daemon address or raw scanner messages to uploaders.
    throw unavailable();
  } finally {
    clearTimeout(timer);
  }

  if (signal.aborted) throw unavailable();
  if (verdict === "infected")
    throw new HTTPException(422, {
      message: "The file scanner rejected this upload.",
    });
  if (verdict !== "clean") throw unavailable();

  return {
    engine: scanner.name,
    scannedAt: new Date().toISOString(),
    verdict,
  };
};
