import { expect, it } from "vitest";

import { readStagedFile } from "./multipart";

const stream = (...chunks: number[][]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(Uint8Array.from(chunk));
      controller.close();
    },
  });

it("checks private staging lengths even when a provider omits the size", async () => {
  await expect(
    readStagedFile({ body: stream([1], [2, 3]) }, 3),
  ).resolves.toEqual(Uint8Array.of(1, 2, 3));
  await expect(
    readStagedFile({ body: stream([1], [2, 3]) }, 2),
  ).rejects.toMatchObject({ status: 400 });
  await expect(readStagedFile({ body: stream([1]) }, 2)).rejects.toMatchObject({
    status: 400,
  });
  await expect(
    readStagedFile({ body: stream([1]), size: 4 }, 1),
  ).rejects.toMatchObject({ status: 400 });
  await expect(readStagedFile(null, 1)).rejects.toMatchObject({ status: 409 });
});
