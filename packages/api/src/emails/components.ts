/**
 * The react-email components for email templates: use them inside
 * `DefaultTemplateEmail`. Published with react-email built in, so an app does
 * not install its preview server and CLI just to send emails. `CodeBlock` and
 * `Markdown` are left out for their size: import those from `react-email`.
 *
 * @example
 * ```tsx
 * import { Section, Text } from "@vitnode/api/emails/components";
 * ```
 */
export {
  Body,
  Button,
  CodeInline,
  Column,
  Container,
  Font,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Tailwind,
  Text,
} from "react-email";

export type { TailwindConfig } from "react-email";
