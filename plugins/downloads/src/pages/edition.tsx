import {
  BooksIcon,
  DownloadSimpleIcon,
  PlusIcon,
  ShoppingBagIcon,
  SignInIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation } from "@tanstack/react-query";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useFormatter } from "use-intl";

import type { Edition, Release } from "../schemas";

import { plugin, resourceHref, useSave, useText } from "./shared";

export const ReleaseRow = ({
  release,
  latest = false,
  children,
}: {
  release: Release;
  latest?: boolean;
  children?: React.ReactNode;
}) => {
  const t = useText();
  const format = useFormatter();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-4">
      <div className="flex min-w-0 flex-1 basis-52 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2 text-sm leading-relaxed">
          <strong className="wrap-anywhere">{release.version}</strong>
          {latest && <Badge variant="info">{t("latest")}</Badge>}
          <time
            className="text-muted-foreground"
            dateTime={release.publishedAt}
          >
            {format.dateTime(new Date(release.publishedAt), {
              dateStyle: "medium",
            })}
          </time>
        </div>
        {release.changelog && (
          <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
            {release.changelog}
          </p>
        )}
        <p className="text-muted-foreground text-sm leading-relaxed wrap-anywhere">
          {release.filename} · {formatBytes(release.size)}
        </p>
      </div>
      {children}
    </div>
  );
};

const downloadUrl = (release: Release) => {
  const path = `/api/${plugin}/catalog/${release.id}/download`;
  return process.env.VITNODE_API_URL
    ? new URL(path, process.env.VITNODE_API_URL).href
    : path;
};
export const DownloadLink = ({ release }: { release: Release }) => {
  const t = useText();
  const href = downloadUrl(release);
  // A native link streams the attachment without buffering the package in the browser.
  return (
    <a className={buttonVariants()} download={release.filename} href={href}>
      <DownloadSimpleIcon aria-hidden weight="duotone" />
      {t("download")}
      <span className="sr-only"> {release.filename}</span>
    </a>
  );
};

export const ClaimButton = ({
  edition,
  download,
}: {
  edition: Edition;
  download?: Release;
}) => {
  const t = useText();
  const save = useSave();
  const claim = useMutation({
    mutationFn: async () =>
      await save(
        fetcher({
          plugin,
          module: "catalog",
          method: "post",
          path: "/claim",
          args: { body: { editionId: edition.id } },
        }),
        t("claimed"),
        edition.name,
        download
          ? () => window.location.assign(downloadUrl(download))
          : undefined,
      ),
  });
  return (
    <Button isLoading={claim.isPending} onClick={() => claim.mutate()}>
      {download ? (
        <DownloadSimpleIcon aria-hidden weight="duotone" />
      ) : (
        <PlusIcon aria-hidden />
      )}
      {t(download ? "download" : "claim")}
    </Button>
  );
};

export const EditionCard = ({
  edition,
  resourceId,
  signedIn,
}: {
  edition: Edition;
  resourceId: number;
  signedIn: boolean;
}) => {
  const t = useText();
  const owned = edition.grants.length > 0;
  const [first, ...rest] = edition.releases;
  const row = (release: Release) => (
    <ReleaseRow
      key={release.id}
      latest={first?.id === release.id}
      release={release}
    >
      {release.canDownload ? (
        <DownloadLink release={release} />
      ) : (
        owned && (
          <span className="text-muted-foreground text-sm">{t("locked")}</span>
        )
      )}
    </ReleaseRow>
  );
  return (
    <article className="bg-card text-card-foreground overflow-hidden rounded-xl border">
      <header className="bg-muted/40 text-foreground flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-balance wrap-anywhere">
            {edition.name}
          </h2>
          <Badge variant={edition.free ? "success" : "outline"}>
            {t(edition.free ? "free" : "licensed")}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {!signedIn ? (
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={
                "/login?returnTo=" +
                encodeURIComponent(resourceHref(resourceId))
              }
            >
              <SignInIcon aria-hidden weight="duotone" />
              {t("signin")}
            </HrefLink>
          ) : (
            <>
              {owned && (
                <HrefLink
                  className={buttonVariants({ variant: "outline" })}
                  href="/downloads/library"
                >
                  <BooksIcon aria-hidden weight="duotone" />
                  {t("library")}
                </HrefLink>
              )}
              {edition.free &&
                !edition.grants.some(grant => grant.source === "free") && (
                  <ClaimButton edition={edition} />
                )}
              {!edition.free && edition.forSale && (
                <HrefLink
                  className={buttonVariants()}
                  href={`/commerce?source=downloads:edition:${edition.id}`}
                >
                  <ShoppingBagIcon aria-hidden weight="duotone" />
                  {t(owned ? "renew" : "offer")}
                </HrefLink>
              )}
            </>
          )}
        </div>
      </header>
      <div className="px-4 sm:px-5">
        {first ? (
          row(first)
        ) : (
          <p className="text-muted-foreground py-5 text-sm">
            {t("no_releases")}
          </p>
        )}
        {rest.length > 0 && (
          <details className="border-t">
            <summary className="cursor-pointer py-4 text-sm font-medium">
              {t("release_history")}
            </summary>
            <div className="divide-y">{rest.map(row)}</div>
          </details>
        )}
      </div>
    </article>
  );
};
