import { DEFAULT_TABLE_PAGE_SIZE } from "@/components/table/url-state";
import { readFirstValue, readPageSize } from "@/lib/table-params";

export const MY_FILES_IDENTITY_ROOT = ["files", "user"] as const;

/** The columns the list route will sort by. Anything else is ignored. */
export const MY_FILES_ORDER_BY = ["createdAt", "name", "size"] as const;
export type MyFilesOrderBy = (typeof MY_FILES_ORDER_BY)[number];

export const MY_FILES_ORDER = ["asc", "desc"] as const;
export type MyFilesOrder = (typeof MY_FILES_ORDER)[number];

export const MY_FILES_MAX_PAGE_SIZE = 100;

export interface MyFilesParams {
  cursor?: string;
  first?: string;
  last?: string;
  order?: MyFilesOrder;
  orderBy?: MyFilesOrderBy;
  page?: string;
  search?: string;
}

export type RawMyFilesParams = Partial<
  Record<keyof MyFilesParams, null | string | string[] | undefined>
>;

export const normalizeMyFilesParams = (
  raw: RawMyFilesParams = {},
): MyFilesParams => {
  const params: MyFilesParams = {};

  const page = readFirstValue(raw.page);
  if (/^[1-9]\d{0,8}$/.test(page) && page !== "1") params.page = page;

  const cursor = params.page ? "" : readFirstValue(raw.cursor);
  if (/^[A-Za-z0-9_-]{1,512}$/.test(cursor)) params.cursor = cursor;

  const first = readPageSize(readFirstValue(raw.first), MY_FILES_MAX_PAGE_SIZE);
  const last = readPageSize(readFirstValue(raw.last), MY_FILES_MAX_PAGE_SIZE);

  if (first !== undefined) {
    params.first = first;
  } else if (params.page !== undefined || last === undefined) {
    params.first = String(DEFAULT_TABLE_PAGE_SIZE);
  } else {
    params.last = last;
  }

  const orderBy = readFirstValue(raw.orderBy) as MyFilesOrderBy;
  if (MY_FILES_ORDER_BY.includes(orderBy)) params.orderBy = orderBy;

  const order = readFirstValue(raw.order) as MyFilesOrder;
  if (MY_FILES_ORDER.includes(order)) params.order = order;

  const search = readFirstValue(raw.search).trim();
  if (search) params.search = search;

  return params;
};
