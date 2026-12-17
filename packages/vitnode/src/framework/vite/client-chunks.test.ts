import { expect, it } from "vitest";

import { createSharedIcons } from "./client-chunks";

it("groups aliases from distinct consumers and keeps picker-only icons lazy", () => {
  const icons = createSharedIcons();
  const file = "/node_modules/lucide-react/dist/esm/icons/arrow-up.mjs";
  const code = 'import { ArrowUpIcon as Up, ArrowUp } from "lucide-react";';
  icons.add(code, "a");
  icons.add(code, "a");
  icons.add("import { ArrowUp } from 'lucide-react'", "b");
  icons.add("import type { ArrowUp } from 'lucide-react'", "types");
  expect(icons.test(file)).toBe(false);

  icons.add('import {\n  ArrowUpIcon, XIcon\n} from "lucide-react"', "c");
  expect(icons.test(file)).toBe(true);
  expect(icons.test(file.replaceAll("/", "\\"))).toBe(true);
  expect(icons.test(file.replace("arrow-up", "x"))).toBe(false);
  expect(icons.test(file.replace("lucide-react", "another-package"))).toBe(
    false,
  );
  expect(createSharedIcons().test(file)).toBe(false);
});
