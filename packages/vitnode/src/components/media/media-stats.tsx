import { useQuery } from "@tanstack/react-query";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { manifest } from "@vitnode/api/manifest";
import { useLocale } from "use-intl";

import { Skeleton } from "@/components/ui/skeleton";
import { fetcher } from "@/tanstack/fetcher";

const storageReport = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    module: "admin/files",
    path: "/media/stats",
    method: "get",
  });
  if (response.status !== 200) throw new Error();
  return await response.json();
};

export const MediaStats = ({ admin }: { admin: boolean }) => {
  const pl = useLocale().startsWith("pl");
  const result = useQuery({
    queryKey: ["media-storage-report"],
    enabled: admin,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: storageReport,
  });
  if (!admin || result.isError)
    return (
      <p role="alert">
        {pl
          ? "Nie udało się odczytać raportu."
          : "Couldn’t load the storage report."}
      </p>
    );
  if (!result.data) return <Skeleton className="h-52" />;
  const data = result.data;
  const sections = [
    [
      "days",
      pl
        ? "Przesłane w ciągu 30 dni"
        : "Uploads retained from the last 30 days",
    ],
    ["types", pl ? "Typy plików" : "File types"],
    ["plugins", pl ? "Wtyczki" : "Plugins"],
    ["largest", pl ? "Największe pliki" : "Largest files"],
    ["users", pl ? "Użytkownicy" : "Members"],
    ["roles", pl ? "Role główne" : "Primary roles"],
  ] as const;
  return (
    <div className="flex max-h-[70dvh] flex-col gap-6 overflow-y-auto overscroll-contain pe-2">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            [pl ? "Razem" : "Total", data.total],
            [pl ? "Kosz" : "Trash", data.trash],
            [pl ? "Wersje" : "Versions", data.versions],
            [pl ? "Duplikaty" : "Duplicate bytes", data.duplicates],
          ] as const
        ).map(([label, value]) => (
          <div
            key={label}
            className="bg-muted text-muted-foreground rounded-xl p-3 text-sm"
          >
            {label}
            <p className="text-foreground text-lg font-semibold tabular-nums">
              {formatBytes(value)}
            </p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        {sections.map(([key, label]) => {
          const values = data[key];
          const high = Math.max(1, ...values.map(row => row.bytes));
          return (
            <section key={key} className="flex min-w-0 flex-col gap-3">
              <h3 className="font-semibold">{label}</h3>
              {!values.length && (
                <p className="text-muted-foreground text-sm">
                  {pl ? "Brak plików" : "No files"}
                </p>
              )}
              {values.map((row, index) => (
                <div key={row.name + index} className="grid gap-1">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="truncate" title={row.name}>
                      {row.name}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatBytes(row.bytes)}
                    </span>
                  </div>
                  <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                    <div
                      className="bg-primary h-full rounded-full"
                      style={{ width: (100 * row.bytes) / high + "%" }}
                    />
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
};
