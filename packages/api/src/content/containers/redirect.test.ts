import { expect, it } from "vitest";

import { containerRedirectUrl } from "./redirect";

it.each([
  "//example.org",
  "/\\evil.org",
  "/a/..//other.com",
  "javascript:alert(1)",
  "data:text/html,test",
  "https://admin:x@example.org",
  "https://a.org\nHeader",
  "http:///example.org",
  "relative",
])("rejects %s", value => {
  expect(containerRedirectUrl(value)).toBeNull();
});
it.each([
  "/blog?a=2#one",
  "https://example.org/a",
  "http://localhost:3000/page",
])("keeps safe URLs %s", value => {
  expect(containerRedirectUrl(value)).toBe(value);
});
