import type { SSOAdapter } from "@/models/sso";

import { hashSsoSecret } from "@/lib/sso-protocol";

import type { IntegrationOperations, IntegrationProvider } from "./provider";
import type { IntegrationKey } from "./store";

/** What one feature of a plugin needs from the member's account at a provider. */
export interface IntegrationPermission {
  /** Stable adapter id. */
  provider: string;
  /** Unique within this plugin. Use a new name for a new purpose. */
  permission: string;
  /** Core derives required scopes from these provider operations. */
  operations: readonly (keyof IntegrationOperations)[];
}

export interface RegisteredIntegration
  extends IntegrationPermission, IntegrationKey {
  adapter?: IntegrationProvider;
  scopes: string[];
}

export const collectIntegrations = (
  plugins: readonly {
    pluginId: string;
    integrations?: readonly IntegrationPermission[];
  }[],
  adapters: readonly SSOAdapter[],
): RegisteredIntegration[] => {
  const providers = new Map<string, IntegrationProvider>();
  for (const adapter of adapters) {
    if (!("integration" in adapter && adapter.integration)) continue;
    if (providers.has(adapter.id))
      throw new Error(`Duplicate integration provider: ${adapter.id}`);
    providers.set(adapter.id, adapter.integration);
  }
  return plugins.flatMap(({ pluginId: plugin, integrations = [] }) => {
    const seen = new Set<string>();
    return integrations.map(declaration => {
      const { provider, permission } = declaration;
      const operations = [...new Set(declaration.operations)].sort();
      if (
        !/^[\w-]{1,128}$/.test(permission) ||
        !/^[\w-]{1,128}$/.test(provider) ||
        seen.has(permission) ||
        !operations.length
      ) {
        throw new Error(
          `Invalid or duplicate integration permission: ${plugin}/${permission}`,
        );
      }
      seen.add(permission);
      const adapter = providers.get(provider);
      const scopes = [
        ...new Set(
          operations.flatMap(name => {
            if (!adapter) return [];
            const op =
              Object.hasOwn(adapter.operations, name) &&
              adapter.operations[name];
            if (!op || !op.scopes.length)
              throw new Error(
                `Unknown integration operation: ${provider}/${name}`,
              );
            return op.scopes;
          }),
        ),
      ].sort();
      const fingerprint = hashSsoSecret(
        JSON.stringify([plugin, provider, permission, operations, scopes]),
      );
      return {
        plugin,
        provider,
        permission,
        operations,
        scopes,
        adapter,
        fingerprint,
      };
    });
  });
};

// Never spread the registry object into a database row, an event or a public response.
export const keyOf = ({
  plugin,
  provider,
  permission,
  fingerprint,
}: IntegrationKey): IntegrationKey => ({
  plugin,
  provider,
  permission,
  fingerprint,
});
