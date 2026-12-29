import React from "react";
import { useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";

import { DateFormat } from "@/components/date-format";
import { ContentDataTable } from "@/components/table/content";
import {
  readTableOrder,
  readTablePage,
  readTablePageSize,
} from "@/components/table/url-state";

import type { Device } from "./devices-query";
import type { RevokeDevice } from "./devices-revoke";

import { SettingsTable } from "../settings-table";
import { deviceIcons, DeviceName } from "./device-item";
import { RevokeDeviceButton } from "./revoke-device-button";

const PAGE_SIZES = [5, 10, 20, 40] as const;
const DEFAULT_ORDER = { column: "lastSeen", order: "desc" } as const;

export const OtherDevicesTable = ({
  devices,
  onRevoke,
}: {
  devices: Device[];
  onRevoke: RevokeDevice;
}) => {
  const t = useTranslations("core.auth.settings.devices");
  const prefix = React.useId();
  // This list can appear under any settings URL. Keep its controls local.
  const [searchParams, setSearchParams] = React.useState(
    () => new URLSearchParams({ first: String(PAGE_SIZES[0]) }),
  );
  const pageSize = readTablePageSize(searchParams);
  const totalPages = Math.ceil(devices.length / pageSize);
  // Revoking the only device on the last page takes us back one page.
  const page = Math.min(readTablePage(searchParams), totalPages);
  const start = (page - 1) * pageSize;
  const { column, order } = readTableOrder(searchParams, DEFAULT_ORDER);
  const edges = devices
    .toSorted((a, b) => {
      const date = column === "expiresAt" ? "expiresAt" : "lastSeen";
      const diff =
        column === "browser"
          ? a.browser.localeCompare(b.browser)
          : new Date(a[date]).getTime() - new Date(b[date]).getTime();
      return order === "asc" ? diff : -diff;
    })
    .slice(start, start + pageSize)
    .map(device => ({ ...device, id: device.publicId }));

  const columns: ColumnDef<Device & { id: string }>[] = [
    {
      accessorKey: "browser",
      header: t("device"),
      className: "whitespace-normal",
      cell: ({ row }) => {
        const Icon = deviceIcons[row.deviceType];
        return (
          <div className="flex flex-col gap-1">
            <div className="flex items-start gap-2 font-medium wrap-anywhere">
              <Icon
                aria-hidden
                className="text-muted-foreground mt-0.5 size-4 shrink-0"
                weight="duotone"
              />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <DeviceName device={row} id={prefix + row.id} />
              </div>
            </div>
            <div className="text-muted-foreground leading-relaxed wrap-anywhere tabular-nums @3xl:hidden">
              <p id={`${prefix}${row.id}-ip`}>
                <span className="sr-only">{t("ip_address")} </span>
                {row.ipAddress}
              </p>
              <p>
                {t("last_active")} <DateFormat date={row.lastSeen} />
              </p>
              <p>
                {t("session_expires")} <DateFormat date={row.expiresAt} />
              </p>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "ipAddress",
      header: t("ip_address"),
      className:
        "hidden wrap-anywhere whitespace-normal tabular-nums @3xl:table-cell",
    },
    {
      accessorKey: "lastSeen",
      header: t("last_active"),
      className: "hidden @3xl:table-cell",
      cell: ({ row }) => <DateFormat date={row.lastSeen} />,
    },
    {
      accessorKey: "expiresAt",
      header: t("session_expires"),
      className: "hidden @3xl:table-cell",
      cell: ({ row }) => <DateFormat date={row.expiresAt} />,
    },
    {
      id: "actions",
      align: "right",
      className: "w-12",
      header: <span className="sr-only">{t("revoke.action")}</span>,
      cell: ({ row }) => (
        <RevokeDeviceButton
          browser={row.browser}
          deviceNameId={`${prefix}${row.id} ${prefix}${row.id}-ip`}
          onRevoke={onRevoke}
          os={row.os}
          publicId={row.publicId}
        />
      ),
    },
  ];

  return (
    <SettingsTable
      onSearchParamsChange={setSearchParams}
      searchParams={searchParams}
    >
      <ContentDataTable
        aria-label={t("other_devices")}
        columns={columns}
        edges={edges}
        id="other-devices-table"
        order={{
          defaultOrder: DEFAULT_ORDER,
          columns: ["browser", "lastSeen", "expiresAt"],
        }}
        pageInfo={
          devices.length > PAGE_SIZES[0]
            ? {
                count: edges.length,
                currentPage: page,
                endCursor: null,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
                pageSize,
                startCursor: null,
                totalCount: devices.length,
                totalPages,
              }
            : undefined
        }
        pageSizeOptions={PAGE_SIZES}
      />
    </SettingsTable>
  );
};
