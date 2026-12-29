import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { useTranslations } from "use-intl";
import { docsOptions, files, folders } from "virtual:vitnode-docs";

import type { DocsRouteData } from "./queries";

import { Failed, Loading, pageUrl, Source } from "./common";
import { adminDocsRoute, treeQuery } from "./queries";
import { parentPath } from "./tree";

export const route = adminDocsRoute("sources");

const Sources = ({ loaderData }: PluginRoutePageProps<DocsRouteData>) => {
  const t = useTranslations("@vitnode/docs.admin");
  const query = useQuery(treeQuery(loaderData.adminId));
  if (query.isPending) return <Loading />;
  if (!query.data)
    return <Failed error={query.error} retry={() => void query.refetch()} />;
  const { manifest, items, source, redirects } = query.data;
  const paths = new Set(files.map(page => page.path));
  const folderPaths = new Set(["", ...folders.map(folder => folder.path)]);
  for (const page of files) {
    let path = parentPath(page.path);
    while (path) {
      folderPaths.add(path);
      path = parentPath(path);
    }
  }
  const published = new Set([...paths].map(pageUrl));
  for (const item of items) {
    if (item.kind === "folder") folderPaths.add(item.path);
    if (item.kind === "page" && item.status !== "draft")
      published.add(pageUrl(item.path));
  }
  const issues: string[] = [];
  if (
    source !== docsOptions.source ||
    manifest.paths.length !== paths.size ||
    manifest.paths.some(path => !paths.has(path))
  )
    issues.push(t("mismatch"));
  for (const item of items) {
    const path = item.path;
    if (paths.has(path)) issues.push(t("collision", { path }));
    if (!folderPaths.has(parentPath(path))) issues.push(t("missing", { path }));
    if (manifest.closedFolders.includes(parentPath(path)))
      issues.push(t("closed", { path: parentPath(path) }));
    if (
      item.kind === "link" &&
      item.href.startsWith(docsOptions.baseUrl + "/") &&
      !published.has(item.href.split(/[?#]/)[0] ?? "")
    )
      issues.push(t("broken", { path: item.href }));
  }
  const counts = [
    { type: "files", count: files.length },
    { type: "admin", count: items.filter(item => item.kind === "page").length },
  ] as const;
  return (
    <>
      <PageTitle desc={t("sources_desc")} h1={loaderData.title} />
      <div className="grid gap-4 sm:grid-cols-2">
        {counts.map(({ type, count }) => (
          <Card key={type} render={<section />}>
            <CardContent className="flex flex-col gap-3">
              <Source value={type} />
              <p className="flex items-center gap-2 text-sm">
                <SlidingNumber
                  className="text-3xl font-semibold"
                  value={count}
                />
                {t("nav.pages")}
              </p>
            </CardContent>
          </Card>
        ))}
        <Card render={<section />}>
          <CardContent>
            <h2 className="text-lg font-semibold">{t("configuration")}</h2>
            <dl className="mt-4 flex flex-col divide-y text-sm">
              {[
                [t("mode"), t(`mode_${source}`)],
                [t("directory"), source === "admin" ? "—" : docsOptions.dir],
                [t("path"), docsOptions.baseUrl],
                [t("version"), manifest.version],
                [t("redirects"), String(Object.keys(redirects).length)],
              ].map(([label, value]) => (
                <div
                  className="flex flex-wrap justify-between gap-2 py-3"
                  key={label}
                >
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-mono break-all">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        <Card render={<section />}>
          <CardContent>
            <h2 className="text-lg font-semibold">{t("diagnostics")}</h2>
            {issues.length ? (
              <ul className="mt-4 flex flex-col gap-3 text-sm">
                {[...new Set(issues)].map(issue => (
                  <li
                    className="flex items-start gap-2 wrap-anywhere"
                    key={issue}
                  >
                    <WarningCircleIcon
                      aria-hidden
                      className="text-destructive size-5 shrink-0"
                      weight="duotone"
                    />
                    {issue}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 flex items-start gap-2 text-sm">
                <CheckCircleIcon
                  aria-hidden
                  className="text-success size-5 shrink-0"
                  weight="duotone"
                />
                {t("healthy")}
              </p>
            )}
            {manifest.closedFolders.length ? (
              <details className="mt-6 text-sm">
                <summary className="cursor-pointer font-medium">
                  {t("locked")}
                </summary>
                <p className="text-muted-foreground my-3 leading-relaxed">
                  {t("locked_help")}
                </p>
                <ul>
                  {manifest.closedFolders.map(path => (
                    <li className="font-mono break-all" key={path}>
                      {pageUrl(path)}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
};

export default Sources;
