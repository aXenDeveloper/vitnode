import { join } from "node:path";

import type { FeaturePages } from "./feature-pages";
import type { PluginPages } from "./plugin-pages";

import { featureFolders } from "../feature/folders";
import { modifiedAt } from "./sources";

/** More pages in one picture are too small to judge. */
export const MAX_CELLS = 8;
/** More pages take longer than somebody waits for after a change. */
export const MAX_PAGES = 12;

/** Who opens a page when nobody was named. */
export type Role = "admin" | "guest" | "member";

export interface PlannedPage {
  as: Role;
  path: string;
}

/** The accounts of `site.yaml` that a check can sign in with. */
export type Roles = Readonly<Record<Exclude<Role, "guest">, boolean>>;

export const isAdminPath = (path: string): boolean =>
  /^(?:\/[a-z]{2,3}(?:-[a-z]+)?)?\/admin(?:[/?]|$)/i.test(path);

/** The app's own feature a path belongs to, or `null`. */
export const featureOf = (root: string, path: string): null | string => {
  const name = /^\/([a-z0-9-]+)$/i.exec(path.split("?")[0])?.[1];

  return name !== undefined && featureFolders(root).has(name) ? name : null;
};

/** The feature a path is a page of: `/bikes`, `/bikes/sold` or `/bikes/3`. */
export const featureAbove = (root: string, path: string): null | string =>
  featureOf(root, `/${path.split(/[/?]/, 2)[1]}`);

/** The features of the app, the one that changed last first. */
export const listFeatures = (root: string): string[] => {
  const changedAt = new Map(
    [...featureFolders(root)].map(([name, dir]) => [
      name,
      modifiedAt(join(dir, "server.ts")) ?? 0,
    ]),
  );

  return [...changedAt.keys()].toSorted(
    (a, b) => (changedAt.get(b) ?? 0) - (changedAt.get(a) ?? 0),
  );
};

/** Pages to open, and the paths there was no room for. */
export interface Plan {
  left: string[];
  pages: PlannedPage[];
}

/** What the features have below their main page, by feature. */
export type Below = ReadonlyMap<string, FeaturePages>;

const memberOr = ({ member }: Roles): Role => (member ? "member" : "guest");

/**
 * Who opens the paths somebody typed: a feature as a guest, as a member and as
 * the administrator, who sees more of it, the AdminCP as the administrator, and
 * anything else as a guest and as a member. The home page comes with a feature,
 * and so do the page of one row and its other pages, as far as there is room.
 */
export const planPaths = (
  paths: readonly string[],
  { below, roles, root }: { below?: Below; roles: Roles; root: string },
): Plan => {
  // A row of its own table looks different from those of the feature's page.
  const rowsOn = (path: string) =>
    [...(below?.values() ?? [])].flatMap(({ others }) =>
      others.filter(other => other.startsWith(`${path}/`)),
    );
  const pages = paths.flatMap((path): PlannedPage[] => {
    const admin: PlannedPage[] = roles.admin ? [{ as: "admin", path }] : [];
    if (featureAbove(root, path) !== null) {
      return [
        { as: "guest", path },
        ...(roles.member ? [{ as: "member" as const, path }] : []),
        ...admin,
        ...(admin.length > 0 && featureOf(root, path) !== null
          ? [{ as: "admin" as const, path: `/admin/features${path}` }]
          : []),
      ];
    }
    if (isAdminPath(path) && admin.length > 0) return admin;

    return [
      { as: "guest", path },
      ...(roles.member ? [{ as: "member" as const, path }] : []),
    ];
  });
  // The home page has a button to every feature.
  const isLinkedFromHome =
    !paths.includes("/") && paths.some(path => featureOf(root, path) !== null);

  const planned = isLinkedFromHome
    ? [{ as: "guest" as const, path: "/" }, ...pages]
    : pages;
  const found = paths
    .flatMap(path => {
      const feature = featureOf(root, path);
      if (feature === null) return rowsOn(path);
      const { others = [], row } = below?.get(feature) ?? {};

      return [...(row === undefined ? [] : [row]), ...others];
    })
    .filter(path => !paths.includes(path));
  const room = Math.max(0, MAX_PAGES - planned.length);

  return {
    left: found.slice(room),
    pages: [
      ...planned,
      ...found.slice(0, room).map(path => ({ as: memberOr(roles), path })),
    ],
  };
};

/**
 * The pages of a check without paths, the most telling first: the home page,
 * the feature that changed last with the page of a row, each plugin with a
 * piece of its content, the other pages of that feature, the other features
 * with theirs, and the AdminCP.
 */
export const planSite = ({
  below,
  features,
  plugins,
  roles,
}: {
  below?: Below;
  features: readonly string[];
  plugins: readonly PluginPages[];
  roles: Roles;
}): Plan => {
  const [newest, ...others] = features.map(name => `/${name}`);
  const admin: PlannedPage[] = roles.admin
    ? [
        {
          as: "admin",
          path: newest === undefined ? "/admin" : `/admin/features${newest}`,
        },
      ]
    : [];
  const asMember = (paths: readonly string[]): PlannedPage[] =>
    paths.map(path => ({ as: memberOr(roles), path }));
  const rowOf = (path: string): string[] => {
    const row = below?.get(path.slice(1))?.row;

    return row === undefined ? [] : [row];
  };
  const othersOf = (path: string) => below?.get(path.slice(1))?.others ?? [];
  const pages: PlannedPage[] = [
    { as: "guest", path: "/" },
    ...(newest === undefined
      ? []
      : [
          { as: memberOr(roles), path: newest },
          ...(roles.admin ? [{ as: "admin" as const, path: newest }] : []),
          ...asMember(rowOf(newest)),
        ]),
    ...plugins.flatMap(({ content, front }): PlannedPage[] => [
      { as: "guest", path: front },
      // Where a guest would only be asked to sign in.
      ...(content === null ? [] : [{ as: memberOr(roles), path: content }]),
    ]),
    ...asMember([
      ...(newest === undefined ? [] : othersOf(newest)),
      ...others.flatMap(path => [path, ...rowOf(path), ...othersOf(path)]),
    ]),
  ];
  const room = MAX_PAGES - admin.length;

  return {
    left: pages.slice(room).map(({ path }) => path),
    pages: [...pages.slice(0, room), ...admin],
  };
};

/**
 * The first `limit` of `cells`: those with a problem before the others, then
 * the pages that no check has shown yet.
 */
export const pickCells = <Cell extends { failed: boolean; isNew?: boolean }>(
  cells: readonly Cell[],
  limit: number,
): Cell[] => {
  const picked = new Set(
    cells
      .toSorted(
        (a, b) =>
          Number(b.failed) - Number(a.failed) ||
          Number(b.isNew ?? false) - Number(a.isNew ?? false),
      )
      .slice(0, limit),
  );

  return cells.filter(cell => picked.has(cell));
};
