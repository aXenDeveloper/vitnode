import { useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import type { DataTableNavigation } from "@/components/table/navigation";

import { FilesWorkspace } from "@/components/media/finder";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { PageTitle } from "@/components/ui/page-title";
import { MyFilesTableContent } from "@/views/files/my-files-table-content";

import type { MyFilesNavigate, MyFilesRouteData } from "./route";
import type { UncheckedMyFilesSearch } from "./route-search";

import { RouteMessages } from "../i18n/route-messages";
import { myFilesQuery, useMyFilesDeleteCallbacks } from "./query";
import { MY_FILES_NAMESPACES } from "./route";
import { myFilesSearchFrom, myFilesSearchParams } from "./route-search";

export interface MyFilesRouteProps extends MyFilesRouteData {
  navigate: MyFilesNavigate;
  search: UncheckedMyFilesSearch;
}

export const MyFilesRouteContent = ({
  description,
  navigate,
  params,
  search,
  title,
  userId,
}: MyFilesRouteProps) => {
  const { data } = useSuspenseQuery(myFilesQuery({ params, userId }));
  const { onDeleteFile, onDeleteFiles } = useMyFilesDeleteCallbacks(userId);

  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({
          resetScroll: false,
          search: myFilesSearchFrom(nextSearch),
        });
      },
      searchParams: myFilesSearchParams(search),
    }),
    [navigate, search],
  );

  return (
    <RouteMessages namespaces={MY_FILES_NAMESPACES}>
      <div className="container mx-auto flex flex-col gap-6 p-4">
        <PageTitle desc={description} h1={title} />

        <FilesWorkspace admin={false}>
          <DataTableNavigationProvider value={navigation}>
            {/* Both deletes refetch only when something actually went: a `409`
              keeps the dialog open, and a bulk run that deleted nothing keeps
              the selection that shows which rows were kept. */}
            <MyFilesTableContent
              data={data}
              onDeleteFile={onDeleteFile}
              onDeleteFiles={onDeleteFiles}
            />
          </DataTableNavigationProvider>
        </FilesWorkspace>
      </div>
    </RouteMessages>
  );
};
