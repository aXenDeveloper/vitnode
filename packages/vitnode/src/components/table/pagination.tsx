import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "../ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { useDataTableUrl } from "./navigation";
import { tablePageWindow } from "./page-window";
import {
  hasTableCursor,
  readTablePage,
  withTablePage,
  withTablePageNumber,
  withTablePageSize,
} from "./url-state";

const PAGE_SIZE_OPTIONS = [10, 20, 30, 40];

type CursorDirection = "next" | "previous";

interface TableUrlControls {
  navigate: (nextSearch: string) => void;
  searchParams: URLSearchParams;
}

const disabledStepProps = {
  "aria-disabled": true as const,
  className: "pointer-events-none opacity-50",
  role: "link",
  tabIndex: -1,
};

const hrefOf = (nextSearch: string) => (nextSearch ? `?${nextSearch}` : "?");

const linkTo =
  (navigate: TableUrlControls["navigate"], nextSearch: string) =>
  (event: React.MouseEvent<HTMLAnchorElement>) => {
    // The browser opens these in a new tab or window, or downloads them.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    navigate(nextSearch);
  };

const PageSizeSelectDataTable = ({
  navigate,
  pageSize,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  searchParams,
}: TableUrlControls & {
  pageSize: number;
  pageSizeOptions?: readonly number[];
}) => {
  const t = useTranslations("core.global");
  const pageSizes = [...new Set([...pageSizeOptions, pageSize])].sort(
    (a, b) => a - b,
  );

  return (
    <Select
      onValueChange={value => {
        if (value == null) {
          return;
        }
        navigate(withTablePageSize(searchParams, value as string));
      }}
      value={`${pageSize}`}
    >
      <SelectTrigger aria-label={t("rows_per_page")} className="w-18" size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent side="top">
        {pageSizes.map(option => (
          <SelectItem key={option} value={`${option}`}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

const CursorPaginationDataTable = ({
  endCursor,
  hasNextPage,
  hasPreviousPage,
  navigate,
  pageSize,
  searchParams,
  startCursor,
}: TableUrlControls & {
  endCursor: null | string;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  pageSize: number;
  startCursor: null | string;
}) => {
  const t = useTranslations("core.global");

  const cursorStepProps = (
    direction: CursorDirection,
    cursor: null | string,
    enabled: boolean,
  ) => {
    if (!enabled) return disabledStepProps;

    const nextSearch = withTablePage(searchParams, {
      cursor,
      direction,
      pageSize,
    });

    return { href: hrefOf(nextSearch), onClick: linkTo(navigate, nextSearch) };
  };

  return (
    <Pagination className="mx-0 w-auto min-w-0 justify-end">
      <PaginationContent className="flex-wrap justify-end">
        <PaginationItem>
          <PaginationPrevious
            text={t("previous")}
            {...cursorStepProps("previous", startCursor, hasPreviousPage)}
          />
        </PaginationItem>
        <PaginationItem>
          <PaginationNext
            text={t("next")}
            {...cursorStepProps("next", endCursor, hasNextPage)}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
};

const NumberedPaginationDataTable = ({
  hasNextPage,
  hasPreviousPage,
  navigate,
  page,
  searchParams,
  totalPages,
}: TableUrlControls & {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  page: number;
  totalPages: number;
}) => {
  const t = useTranslations("core.global");

  const hrefFor = (nextPage: number) =>
    hrefOf(withTablePageNumber(searchParams, nextPage));
  const goTo = (nextPage: number) =>
    linkTo(navigate, withTablePageNumber(searchParams, nextPage));
  const stepProps = (nextPage: number, enabled: boolean) =>
    enabled
      ? { href: hrefFor(nextPage), onClick: goTo(nextPage) }
      : disabledStepProps;

  return (
    <Pagination className="mx-0 w-auto min-w-0 justify-end">
      <PaginationContent className="flex-wrap justify-end">
        <PaginationItem>
          <PaginationPrevious
            text={t("previous")}
            {...stepProps(page - 1, hasPreviousPage)}
          />
        </PaginationItem>

        <PaginationItem className="@3xl:hidden">
          <span className="text-muted-foreground px-2 text-sm tabular-nums">
            {t("page_of", { page, total: totalPages })}
          </span>
        </PaginationItem>

        {tablePageWindow({ current: page, total: totalPages }).map(
          (slot, index) => (
            <PaginationItem
              className="hidden @3xl:block"
              key={
                slot === "ellipsis"
                  ? `gap-${index === 1 ? "start" : "end"}`
                  : slot
              }
            >
              {slot === "ellipsis" ? (
                <PaginationEllipsis />
              ) : (
                <PaginationLink
                  href={hrefFor(slot)}
                  isActive={slot === page}
                  onClick={goTo(slot)}
                >
                  {slot}
                </PaginationLink>
              )}
            </PaginationItem>
          ),
        )}

        <PaginationItem>
          <PaginationNext
            text={t("next")}
            {...stepProps(page + 1, hasNextPage)}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
};

const RangeSummaryDataTable = ({
  count,
  page,
  pageSize,
  totalCount,
}: {
  count: number;
  page: null | number;
  pageSize: number;
  totalCount: number;
}) => {
  const t = useTranslations("core.global");

  if (count === 0) {
    return t("results_not_found");
  }
  if (page == null) {
    return null;
  }

  const from = (page - 1) * pageSize + 1;

  return t("showing_range", { from, to: from + count - 1, total: totalCount });
};

export const PaginationDataTable = ({
  pageSizeOptions,
  pageInfo: {
    count,
    currentPage,
    endCursor,
    hasNextPage,
    hasPreviousPage,
    pageSize,
    startCursor,
    totalCount,
    totalPages,
  },
}: {
  pageInfo: {
    count: number;
    currentPage: null | number;
    endCursor: null | string;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    pageSize: number;
    startCursor: null | string;
    totalCount: number;
    totalPages: number;
  };
  /** Available row counts, in addition to the current page size. */
  pageSizeOptions?: readonly number[];
}) => {
  const t = useTranslations("core.global");
  const { committedSearchParams, isPending, navigate, searchParams } =
    useDataTableUrl();
  const isCursor = currentPage === null && hasTableCursor(searchParams);
  const page = isCursor ? null : (currentPage ?? readTablePage(searchParams));
  // The summary describes the rows on screen, so it waits for the committed
  // URL - the API leaves `currentPage` null when the URL names no page.
  const shownPage =
    currentPage === null && hasTableCursor(committedSearchParams)
      ? null
      : (currentPage ?? readTablePage(committedSearchParams));
  const showCursorPagination = isCursor && (hasPreviousPage || hasNextPage);
  const showNumberedPagination = page != null && totalPages > 1;

  return (
    <div className="@container w-full">
      <div
        aria-busy={isPending}
        className={cn(
          "flex w-full flex-wrap gap-3 px-4 pt-3 pb-1.5",
          showCursorPagination || showNumberedPagination
            ? "flex-col @2xl:flex-row @2xl:items-center @2xl:justify-between"
            : "flex-wrap items-center justify-between",
          isPending && "pointer-events-none opacity-60",
        )}
      >
        <p
          aria-live="polite"
          className="text-muted-foreground text-sm tabular-nums"
        >
          <RangeSummaryDataTable
            count={count}
            page={shownPage}
            pageSize={pageSize}
            totalCount={totalCount}
          />
        </p>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 @2xl:justify-end @2xl:gap-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span aria-hidden className="text-muted-foreground text-sm">
              {t("rows_per_page")}
            </span>
            <PageSizeSelectDataTable
              navigate={navigate}
              pageSize={pageSize}
              pageSizeOptions={pageSizeOptions}
              searchParams={searchParams}
            />
          </div>

          {showCursorPagination && (
            <CursorPaginationDataTable
              endCursor={endCursor}
              hasNextPage={hasNextPage}
              hasPreviousPage={hasPreviousPage}
              navigate={navigate}
              pageSize={pageSize}
              searchParams={searchParams}
              startCursor={startCursor}
            />
          )}
          {showNumberedPagination && (
            <NumberedPaginationDataTable
              hasNextPage={hasNextPage}
              hasPreviousPage={hasPreviousPage}
              navigate={navigate}
              page={page}
              searchParams={searchParams}
              totalPages={totalPages}
            />
          )}
        </div>
      </div>
    </div>
  );
};
