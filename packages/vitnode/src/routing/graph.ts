import type {
  PluginRoute,
  PluginRouteSegment,
} from "@vitnode/api/routing/types";

import {
  formatRoutePath,
  relativeRouteSegments,
  routeMatchKey,
} from "@vitnode/api/routing/path";

import { PluginRouteError } from "./errors";
import { normalizeNamespaceList } from "./namespaces";
import { comparePluginRoutes } from "./order";

export interface PluginRouteNode {
  /** In manifest order: static before dynamic, shallow before deep. */
  children: PluginRouteNode[];
  /** How many parents are above this route. A root is `0`. */
  depth: number;

  isIndex: boolean;
  parent: null | PluginRouteNode;

  relativePath: string;
  /** {@link PluginRouteNode.relativePath}, parsed. Empty for an index route. */
  relativeSegments: PluginRouteSegment[];
  route: PluginRoute;
}

export interface PluginRouteGraph {
  byId: ReadonlyMap<string, PluginRouteNode>;

  nodes: PluginRouteNode[];
  /** The routes with no parent, in manifest order. */
  roots: PluginRouteNode[];
}

const fail = (
  code: PluginRouteError["code"],
  route: PluginRoute,
  message: string,
  conflictsWith?: PluginRoute,
): never => {
  throw new PluginRouteError(message, {
    code,
    conflictsWith: conflictsWith && {
      pluginId: conflictsWith.pluginId,
      routeId: conflictsWith.id,
    },
    path: route.path,
    pluginId: route.pluginId,
    routeId: route.id,
  });
};

export const buildPluginRouteGraph = (
  manifest: readonly PluginRoute[],
): PluginRouteGraph => {
  const byId = new Map<string, PluginRouteNode>();

  for (const route of manifest) {
    const existing = byId.get(route.id);

    if (existing) {
      fail(
        "duplicate-id",
        route,
        `Duplicate plugin route id "${route.id}" in the route manifest.`,
        existing.route,
      );
    }

    byId.set(route.id, {
      children: [],
      depth: -1,
      isIndex: false,
      parent: null,
      relativePath: route.path,
      relativeSegments: route.parentId === null ? [...route.segments] : [],
      route,
    });
  }

  const roots: PluginRouteNode[] = [];

  // Pass one: who hangs from whom. A cycle has to be ruled out before anything
  // walks the tree or compares paths.
  for (const node of byId.values()) {
    const { route } = node;
    const { parentId } = route;

    if (parentId === null) {
      roots.push(node);
      continue;
    }

    if (parentId === route.id) {
      fail(
        "parent-cycle",
        route,
        `Plugin route "${route.id}" is its own parent.`,
      );
    }

    const parent = byId.get(parentId);

    if (!parent) {
      fail(
        "unknown-parent",
        route,
        `Plugin route "${route.id}" declares the parent "${parentId}", which no route in the manifest has. A parent is the layout this route was nested inside in its plugin's own route tree.`,
      );

      continue;
    }

    if (parent.route.pluginId !== route.pluginId) {
      fail(
        "cross-plugin-parent",
        route,
        `Plugin route "${route.id}" declares the parent "${parentId}", which belongs to ${parent.route.pluginId}. A route may only be nested inside a layout from its own plugin.`,
        parent.route,
      );
    }

    if (parent.route.kind !== "layout") {
      fail(
        "invalid-parent-kind",
        route,
        `Plugin route "${route.id}" declares the parent "${parentId}", which is a ${parent.route.kind} rather than a layout. Only a layout can have routes inside it.`,
        parent.route,
      );
    }

    // A child renders in its layout's shell, so its own area is never
    // consulted. A page marked `admin` under a `main` layout would render on
    // the public site, outside the AdminCP session guard. Refused rather than
    // inherited, so the manifest always says what the route does.
    if (parent.route.area !== route.area) {
      fail(
        "cross-area-parent",
        route,
        `Plugin route "${route.id}" is in the "${route.area}" area but declares the parent "${parentId}", which is in "${parent.route.area}". A nested route renders in the shell its layout renders in, so the two have to agree - change one of them.`,
        parent.route,
      );
    }

    node.parent = parent;
    parent.children.push(node);
  }

  // Pass two: depth, ordering and the requirement rule, walking down from the
  // roots. A node this never reaches is part of a cycle.
  const nodes: PluginRouteNode[] = [];

  const compareNodes = (a: PluginRouteNode, b: PluginRouteNode) =>
    comparePluginRoutes(a.route, b.route);

  const walk = (
    node: PluginRouteNode,
    depth: number,
    inheritedFrom: null | PluginRouteNode,
  ): void => {
    node.depth = depth;
    nodes.push(node);

    const declared = node.route.requires;
    const inherited = inheritedFrom?.route.requires ?? null;

    if (inherited !== null && declared !== null && declared !== inherited) {
      fail(
        "conflicting-requires",
        node.route,
        `Plugin route "${node.route.id}" requires "${declared}" but sits inside "${inheritedFrom?.route.id}", which requires "${inherited}". No visitor could ever reach it.`,
        inheritedFrom?.route,
      );
    }

    // The effective requirement is passed down and never written back onto the
    // route. A node that declares nothing forwards its ancestor's.
    const source = declared === null ? inheritedFrom : node;

    node.children.sort(compareNodes);

    for (const child of node.children) walk(child, depth + 1, source);
  };

  roots.sort(compareNodes);

  for (const root of roots) walk(root, 0, null);

  for (const node of byId.values()) {
    if (node.depth !== -1) continue;

    fail(
      "parent-cycle",
      node.route,
      `Plugin route "${node.route.id}" is in a parent cycle - following its parents never reaches a route without one.`,
    );
  }

  // Pass three: what each child adds to its parent's path. A child that is not
  // inside its parent is refused.
  for (const node of byId.values()) {
    const { parent, route } = node;

    if (parent === null) continue;

    const relative = relativeRouteSegments(
      parent.route.segments,
      route.segments,
    );

    if (relative === null) {
      fail(
        "invalid-parent-path",
        route,
        `Plugin route "${route.id}" claims "${route.path}", which is not inside its parent "${parent.route.path}". A nested route declares its full path, and that path has to start with its layout's - including the parameter names.`,
        parent.route,
      );

      continue;
    }

    if (relative.length === 0 && route.kind === "layout") {
      fail(
        "invalid-parent-path",
        route,
        `Plugin route "${route.id}" is a layout at "${route.path}", which is exactly its parent "${parent.route.path}". A nested layout has to add at least one path segment - a layout that adds none would be a pathless group, which VitNode plugin routes do not represent.`,
        parent.route,
      );
    }

    node.isIndex = relative.length === 0;
    node.relativeSegments = relative;
    node.relativePath = formatRoutePath(relative);
  }

  for (const node of byId.values()) {
    if (node.route.kind === "layout" && node.children.length === 0) {
      fail(
        "childless-layout",
        node.route,
        `Plugin route "${node.route.id}" is a layout with no routes inside it. A layout claims no URL of its own, so nothing would ever render it - give it an \`index()\` route, or make it a \`page()\`.`,
      );
    }
  }

  // Pass four: two routes that answer the same URLs. `buildPluginRouteManifest`
  // already refuses two routes of the same kind at one path. Across kinds only
  // one pair is legal: a layout, which claims no URL, and its own index child.
  // The router would refuse the rest too, but without naming either plugin.
  //
  // Runs here, not only in the manifest builder, because the runtime rebuilds
  // the graph from the generated file with this same function.
  //
  // Keyed on the URL without `area`: every shell is pathless, so an area picks
  // the frame around a page and never the URL it answers.
  const byMatchKey = Map.groupBy(byId.values(), node =>
    routeMatchKey(node.route.segments),
  );

  for (const claimants of byMatchKey.values()) {
    if (claimants.length < 2) continue;
    // The only legal pair is a layout and its own index page.
    const [a, b] = claimants;
    if (
      claimants.length === 2 &&
      ((a.isIndex && a.parent === b) || (b.isIndex && b.parent === a))
    )
      continue;

    // Keep diagnostics deterministic across manifest orderings.
    const [first, second] = claimants.sort(compareNodes);

    fail(
      "duplicate-path",
      second.route,
      `Plugin route path collision on "${second.route.path}" (${second.route.area}): ${first.route.pluginId} already owns "${first.route.path}" as a ${first.route.kind} ("${first.route.id}", ${first.route.area}), and ${second.route.pluginId} declares it as a ${second.route.kind} ("${second.route.id}"). Both match the same URLs - a shell is pathless, so an area frames a page rather than moving it - and VitNode will not let a router's ordering decide which one answers. Rename one of them. Only a layout and the index page inside it may share a path.`,
      first.route,
    );
  }

  return { byId, nodes, roots };
};

export const pluginRouteNamespaces = (node: PluginRouteNode): string[] => {
  const namespaces: string[] = [];

  for (
    let current: null | PluginRouteNode = node;
    current !== null;
    current = current.parent
  ) {
    namespaces.push(...current.route.messages);
  }

  return normalizeNamespaceList(namespaces);
};
