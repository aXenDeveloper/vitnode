import type { AbstractIntlMessages } from "use-intl";

import { createTranslator } from "use-intl";

import type { HeaderNavTranslate } from "@/views/layouts/theme/header/header-nav";

import {
  navigationMessageNamespace,
  navigationMessageNamespaces,
} from "@/lib/navigation";
import { fitNamespaceList } from "@/routing/namespaces";
import { getVitNodeConfig } from "@/vitnode.config";

import { GLOBAL_NAMESPACE, intlQueryOptions } from "../i18n/query";
import { navItemMessageKeys } from "../site-navigation/items";

// The loader and the shell share the configured keys. Published menus and
// translated messages still come from the request's own queries.
const namespacesByConfig = new WeakMap<
  ReturnType<typeof getVitNodeConfig>,
  string[]
>();

/** One request for the configured menus and plugin labels in this locale. */
export const navigationIntlQueryOptions = (locale: string) => {
  const config = getVitNodeConfig();
  let namespaces = namespacesByConfig.get(config);
  if (!namespaces) {
    namespaces = fitNamespaceList([
      ...navigationMessageNamespaces(config.navigation),
      ...navItemMessageKeys(config.plugins).flatMap(
        key => navigationMessageNamespace(key) ?? [],
      ),
    ]);
    if (!namespaces.length) namespaces.push(GLOBAL_NAMESPACE);
    namespacesByConfig.set(config, namespaces);
  }
  return intlQueryOptions({ locale, namespaces });
};

/** Translates configured menu keys from `messages`; `undefined` for a missing key. */
export const headerNavTranslator = (
  locale: string,
  messages: AbstractIntlMessages,
): HeaderNavTranslate => {
  const translators = new Map<string, ReturnType<typeof createTranslator>>();

  return key => {
    const namespace = navigationMessageNamespace(key);
    if (namespace === null) return undefined;

    const translator =
      translators.get(namespace) ??
      createTranslator({ locale, messages, namespace });
    translators.set(namespace, translator);
    const name = key.slice(namespace.length + 1);

    return translator.has(name) ? translator(name) : undefined;
  };
};
