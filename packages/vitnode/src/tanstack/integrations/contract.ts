/** What one plugin needs from the member's account, and whether it has it. */
export interface IntegrationItem {
  active: boolean;
  configured: boolean;
  consented: boolean;
  permission: string;
  plugin: string;
  provider: string;
}

export interface IntegrationList {
  items: IntegrationItem[];
}

/** Whether a provider's answer belongs to a permission update, not to a sign-in. */
export const isIntegrationState = (state?: string): state is string =>
  !!state && /^iu_[0-9a-f]{64}$/.test(state);

/** What a member can do about their account at one provider. */
export const providerAccess = (
  items: readonly IntegrationItem[],
  provider: string,
) => {
  const own = items.filter(item => item.provider === provider);

  return {
    /** Plugins may already use the account, or could until something changed. */
    isGranted: own.some(item => item.consented),
    /** Something plugins need is still missing from the account. */
    needsUpdate: own.some(item => item.configured && !item.active),
  };
};

/** A display name for a provider with no sign-in button to name it. */
export const providerNameOf = (id: string) =>
  id.charAt(0).toUpperCase() + id.slice(1);
