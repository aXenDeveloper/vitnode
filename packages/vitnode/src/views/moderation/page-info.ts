/** The table pagination of a page the API numbers and counts in full. */
export const pageInfoOf = ({
  items,
  page,
  pageSize,
  total,
}: {
  items: readonly unknown[];
  page: number;
  pageSize: number;
  total: number;
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    count: items.length,
    currentPage: page,
    endCursor: null,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
    pageSize,
    startCursor: null,
    totalCount: total,
    totalPages,
  };
};
