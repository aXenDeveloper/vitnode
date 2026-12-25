/** A provider id as the `{providerId}` path parameter of an SSO route. */
export const providerParam = (providerId: string) => ({
  providerId: encodeURIComponent(providerId),
});
