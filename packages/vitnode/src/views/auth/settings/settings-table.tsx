import React from "react";

import { DataTableNavigationProvider } from "@/components/table/navigation";

/** Holds a settings table's page, size and order outside the shared URL. */
export const SettingsTable = ({
  children,
  onSearchParamsChange,
  searchParams,
}: {
  children: React.ReactNode;
  onSearchParamsChange: (next: URLSearchParams) => void;
  searchParams: URLSearchParams;
}) => {
  const table = React.useRef<HTMLDivElement>(null);

  return (
    <DataTableNavigationProvider
      value={{
        navigate: next => {
          // A shorter last page would leave the next settings section in view.
          const element = table.current;
          if (element && element.getBoundingClientRect().top < 0) {
            element.scrollIntoView({ block: "start", behavior: "instant" });
          }
          onSearchParamsChange(new URLSearchParams(next));
        },
        searchParams,
      }}
    >
      <div className="-mx-4 scroll-mt-32 sm:-mx-5 md:scroll-mt-20" ref={table}>
        {children}
      </div>
    </DataTableNavigationProvider>
  );
};
