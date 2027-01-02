import type { SetupClient } from "./define";

interface Page<Edge> {
  edges: Edge[];
  pageInfo: { endCursor: null | string; hasNextPage: boolean };
}

/** Every row of a paginated admin list. */
export const readAllPages = async <Edge>(
  client: SetupClient,
  path: string,
  query: Record<string, string>,
): Promise<Edge[]> => {
  const edges: Edge[] = [];
  let cursor: null | string = null;

  do {
    const params = new URLSearchParams({
      ...query,
      first: "100",
      ...(cursor === null ? {} : { cursor }),
    });
    const page: Page<Edge> = await client.send<Page<Edge>>(
      `${path}?${params.toString()}`,
    );
    edges.push(...page.edges);
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (cursor !== null);

  return edges;
};
