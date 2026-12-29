import { type BreadcrumbCrumb, humanize } from "@/views/breadcrumb/crumb";

import type { NavAdminParent } from "../sidebar/nav/nav-model";

import { normalizeUrl } from "../normalize-url";

export type { BreadcrumbCrumb };

const flattenNav = (nav: NavAdminParent[]) => {
  // A group may name a segment without exposing an index page. Only link
  // destinations that also appear as leaves in this staff member’s menu.
  const destinations = new Set<string>();
  const labels = new Map<string, string>();
  const setIfAbsent = (href: string, title: string) => {
    const key = normalizeUrl(href);
    if (!labels.has(key)) labels.set(key, title);
  };

  for (const parent of nav) {
    setIfAbsent(`/admin/${parent.id}`, parent.title);

    for (const item of parent.items) {
      setIfAbsent(item.href, item.title);
      if (!item.items?.length) destinations.add(normalizeUrl(item.href));

      for (const subItem of item.items ?? []) {
        setIfAbsent(subItem.href, subItem.title);
        destinations.add(normalizeUrl(subItem.href));
      }
    }
  }

  return { destinations, labels };
};

export const resolveBreadcrumb = (
  nav: NavAdminParent[],
  segments: string[],
): BreadcrumbCrumb[] => {
  const { destinations, labels } = flattenNav(nav);

  return segments.map((segment, index) => {
    const href = `/admin/${segments.slice(0, index + 1).join("/")}`;
    const key = normalizeUrl(href);
    const known = labels.get(key);
    const isCurrent = index === segments.length - 1;

    return {
      href,
      isCurrent,
      isKnown: known !== undefined,
      isLink: !isCurrent && destinations.has(key),
      label: known ?? humanize(segment),
    };
  });
};

const navItemLabel = (
  nav: NavAdminParent[],
  href: string,
): string | undefined => {
  const key = normalizeUrl(href);

  return nav
    .flatMap(parent => parent.items)
    .flatMap(item => [item, ...(item.items ?? [])])
    .find(item => normalizeUrl(item.href) === key)?.title;
};

export const appendPageCrumb = (
  nav: NavAdminParent[],
  crumbs: BreadcrumbCrumb[],
): BreadcrumbCrumb[] => {
  const last = crumbs.at(-1);
  if (!last) return crumbs;

  const label = navItemLabel(nav, last.href);
  if (label === undefined || label === last.label) return crumbs;

  return [
    ...crumbs.slice(0, -1),
    { ...last, isCurrent: false, isLink: false },
    { href: last.href, isCurrent: true, isKnown: true, isLink: false, label },
  ];
};
