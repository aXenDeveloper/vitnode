import {
  CalendarIcon,
  GlobeIcon,
  HardDrivesIcon,
  HashIcon,
  PlugIcon,
  UserIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import type { DebugLogRow } from "../../../debug-query";

import { BadgeStatus } from "../../badges/badge-status";
import { BadgeTypeLog } from "../../badges/badge-type-log";

export const ContentMoreActionSystemLogs = ({
  content,
  ipAddress,
  pluginId,
  createdAt,
  type,
  id,
  method,
  path,
  userAgent,
  statusCode,
  user,
}: DebugLogRow) => {
  const t = useTranslations("admin.debug.logs.more");

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HashIcon aria-hidden className="size-4" weight="duotone" />
            {t("log_overview.title")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="flex flex-col gap-2">
              <span className="text-muted-foreground text-xs font-medium">
                {t("log_overview.log_type")}
              </span>
              <div className="flex">
                <BadgeTypeLog type={type} />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-muted-foreground text-xs font-medium">
                {t("log_overview.status_code")}
              </span>
              <div className="flex">
                <BadgeStatus statusCode={statusCode} />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label
                className="text-muted-foreground text-xs font-medium"
                htmlFor="log-id"
              >
                {t("log_overview.log_id")}
              </Label>
              <Input id="log-id" readOnly value={`#${id}`} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="flex flex-col gap-2">
              <span className="text-muted-foreground flex items-center gap-1 text-xs font-medium">
                <CalendarIcon aria-hidden className="size-3" weight="duotone" />
                {t("log_overview.created_at")}
              </span>
              <div className="text-sm">
                <DateFormat date={createdAt} />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label
                className="text-muted-foreground flex items-center gap-1 text-xs font-medium"
                htmlFor="plugin-id"
              >
                <PlugIcon aria-hidden className="size-3" weight="duotone" />
                {t("log_overview.plugin")}
              </Label>
              <Input id="plugin-id" readOnly value={pluginId} />
            </div>
            {user && (
              <div className="flex flex-col gap-2">
                <span className="text-muted-foreground flex items-center gap-1 text-xs font-medium">
                  <UserIcon aria-hidden className="size-3" weight="duotone" />
                  {t("log_overview.user")}
                </span>
                <Link
                  className="border-input bg-background hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 block rounded-md border px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3"
                  to={`/admin/core/users/${user.id}`}
                >
                  {user.name} (#{user.id})
                </Link>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GlobeIcon aria-hidden className="size-4" weight="duotone" />
            {t("request_information.title")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <Label
                className="text-muted-foreground text-xs font-medium"
                htmlFor="ip-address"
              >
                {t("request_information.ip_address")}
              </Label>
              <Input id="ip-address" readOnly value={ipAddress} />
            </div>
            <div className="flex flex-col gap-3">
              <span className="text-muted-foreground text-xs font-medium">
                {t("request_information.request_method")}
              </span>
              <div className="flex">
                <Badge className="px-3 py-1" variant="outline">
                  {method}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <Label
              className="text-muted-foreground text-xs font-medium"
              htmlFor="request-url"
            >
              {t("request_information.request_url")}
            </Label>
            <Input id="request-url" readOnly value={path} />
          </div>

          {userAgent && (
            <div className="flex flex-col gap-3">
              <Label
                className="text-muted-foreground text-xs font-medium"
                htmlFor="user-agent"
              >
                {t("request_information.user_agent")}
              </Label>
              <Textarea
                className="resize-none font-mono"
                id="user-agent"
                readOnly
                value={userAgent}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HardDrivesIcon aria-hidden className="size-4" weight="duotone" />
            {t("log_content.title")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2">
            <Label
              className="text-muted-foreground text-xs font-medium"
              htmlFor="log-content"
            >
              {t("log_content.full_log")}
            </Label>
            <Textarea
              className="min-h-30 font-mono"
              id="log-content"
              readOnly
              value={content}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
