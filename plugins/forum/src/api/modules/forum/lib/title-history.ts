interface Revision {
  actorUserId: null | number;
  historical: boolean;
  id: number;
  title: null | string;
  at: string;
  version: number;
}

/** Rows arrive newest first. Never bridge a gap left by a non-public revision. */
export const titleChanges = (rows: readonly Revision[]) =>
  rows.flatMap((row, index) => {
    const previous = rows[index + 1];
    if (
      !previous?.title ||
      !row.title ||
      row.historical ||
      previous.version + 1 !== row.version ||
      previous.title === row.title
    )
      return [];
    return [
      {
        id: row.id,
        actorUserId: row.actorUserId,
        at: row.at,
        before: previous.title,
        after: row.title,
      },
    ];
  });
