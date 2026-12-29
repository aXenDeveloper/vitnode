// Limit parameters and memory per statement. Run in order so transactional
// callers can share one connection and stop immediately on failure.
export const forEachSqlBatch = async <T>(
  rows: T[],
  parameters: number,
  run: (page: T[]) => PromiseLike<unknown>,
) => {
  const size = Math.max(1, Math.min(500, Math.floor(32000 / parameters)));
  if (rows.length <= size) {
    if (rows.length) await run(rows);
    return;
  }
  let offset = 0;
  while (offset < rows.length) {
    const page = rows.slice(offset, offset + size);
    await run(page);
    offset += page.length;
  }
};
