import { StackTrace } from "@vitnode/core/components/ui/stack-trace";

const LOG = [
  "The mail server rejected the message.",
  "Response: 550 Mailbox not found",
  "Recipient: noah@example.com",
  "Host: 192.0.2.24",
].join("\n");

const StackTracePlainPreview = () => (
  <StackTrace
    className="not-prose w-full max-w-2xl"
    labels={{
      copy: "Copy summary",
      fullLog: "Full log",
      library: (count, names) => `${count} in ${names}`,
      line: line => `line ${line}`,
      steps: "Steps, latest first",
      summary: (steps, own) => `${steps} steps, ${own} in your files`,
      title: "Mail log",
    }}
    value={LOG}
  />
);

export default StackTracePlainPreview;
