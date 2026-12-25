import { createServer, type Socket } from "node:net";

export interface Mail {
  /** Decoded text part, with the links as the customer would see them. */
  html: string;
  subject: string;
  text: string;
  to: string[];
}

export interface MailSink {
  close: () => Promise<void>;
  /** Everything one mailbox owner received, oldest first. */
  messages: (owner: string) => Mail[];
  port: number;
  /** Refuse the next `count` messages of one owner, as a broken relay would. */
  refuse: (owner: string, count: number) => void;
}

const decodeQuotedPrintable = (body: string): string =>
  Buffer.from(
    body
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9A-F]{2})/gi, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      ),
    "latin1",
  ).toString("utf8");

const decodeWords = (value: string): string =>
  value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(
      /=\?utf-8\?([bq])\?(.*?)\?=/gi,
      (_, encoding: string, text: string) =>
        encoding.toLowerCase() === "b"
          ? Buffer.from(text, "base64").toString("utf8")
          : decodeQuotedPrintable(text.replaceAll("_", " ")),
    );

interface Part {
  content: string;
  headers: Map<string, string>;
}

const parsePart = (raw: string): Part => {
  const split = raw.search(/\r?\n\r?\n/);
  const headers = new Map<string, string>();
  for (const line of raw
    .slice(0, split)
    .replace(/\r?\n[ \t]+/g, " ")
    .split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon > 0) {
      headers.set(
        line.slice(0, colon).toLowerCase(),
        line.slice(colon + 1).trim(),
      );
    }
  }

  return { content: raw.slice(split).replace(/^\r?\n\r?\n/, ""), headers };
};

/** The decoded text and HTML of a message, whatever its nesting. */
const readBodies = (raw: string): { html: string; text: string } => {
  const { content, headers } = parsePart(raw);
  const type = headers.get("content-type") ?? "text/plain";
  const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1];
  if (boundary) {
    return content
      .split(`--${boundary}`)
      .slice(1, -1)
      .map(part => readBodies(part.replace(/^\r?\n/, "")))
      .reduce(
        (all, part) => ({
          html: all.html + part.html,
          text: all.text + part.text,
        }),
        { html: "", text: "" },
      );
  }
  const encoding = headers.get("content-transfer-encoding")?.toLowerCase();
  const decoded =
    encoding === "base64"
      ? Buffer.from(content, "base64").toString("utf8")
      : encoding === "quoted-printable"
        ? decodeQuotedPrintable(content)
        : content;

  return /text\/html/i.test(type)
    ? { html: decoded, text: "" }
    : { html: "", text: decoded };
};

/**
 * An SMTP server on 127.0.0.1 that keeps what it gets in memory and delivers
 * nothing. The login's user name says whose mailbox a message belongs to, so
 * every site of a run can use the same server.
 */
export const startMailSink = async (): Promise<MailSink> => {
  const boxes = new Map<string, Mail[]>();
  const refusals = new Map<string, number>();
  const sockets = new Set<Socket>();

  const server = createServer(socket => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    socket.setEncoding("latin1");
    const reply = (line: string) => socket.write(`${line}\r\n`);
    let buffer = "";
    let owner = "";
    let recipients: string[] = [];
    let mode: "command" | "data" | "login-password" | "login-user" = "command";

    const receive = (raw: string) => {
      const remaining = refusals.get(owner) ?? 0;
      if (remaining > 0) {
        refusals.set(owner, remaining - 1);
        reply("451 4.3.0 Refused by the test");

        return;
      }
      const { headers } = parsePart(raw);
      const mail = {
        ...readBodies(raw),
        subject: decodeWords(headers.get("subject") ?? ""),
        to: recipients,
      };
      boxes.set(owner, [...(boxes.get(owner) ?? []), mail]);
      reply("250 2.0.0 Kept");
    };
    const command = (line: string) => {
      const verb = line.slice(0, 4).toUpperCase();
      if (verb === "EHLO") {
        socket.write(
          "250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n",
        );
      } else if (verb === "AUTH") {
        const [, method, initial] = line.split(" ");
        if (method.toUpperCase() === "PLAIN" && initial) {
          owner =
            Buffer.from(initial, "base64").toString().split("\0")[1] ?? "";
          reply("235 2.7.0 Accepted");
        } else {
          mode = "login-user";
          reply("334 VXNlcm5hbWU6");
        }
      } else if (verb === "MAIL") {
        recipients = [];
        reply("250 2.1.0 Ok");
      } else if (verb === "RCPT") {
        const address = /<([^>]*)>/.exec(line)?.[1];
        if (address) recipients.push(address.toLowerCase());
        reply("250 2.1.5 Ok");
      } else if (verb === "DATA") {
        mode = "data";
        reply("354 Go ahead");
      } else if (verb === "QUIT") {
        reply("221 2.0.0 Bye");
        socket.end();
      } else {
        reply("250 Ok");
      }
    };

    reply("220 localhost ESMTP");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        if (mode === "data") {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end === -1) return;
          const raw = buffer.slice(0, end).replace(/^\.\./gm, ".");
          buffer = buffer.slice(end + 5);
          mode = "command";
          receive(raw);
          continue;
        }
        const end = buffer.indexOf("\r\n");
        if (end === -1) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (mode === "login-user") {
          owner = Buffer.from(line, "base64").toString();
          mode = "login-password";
          reply("334 UGFzc3dvcmQ6");
        } else if (mode === "login-password") {
          mode = "command";
          reply("235 2.7.0 Accepted");
        } else {
          command(line);
        }
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();

  return {
    close: async () => {
      sockets.forEach(socket => socket.destroy());
      await new Promise(resolve => server.close(resolve));
    },
    messages: owner => boxes.get(owner) ?? [],
    port: address && typeof address === "object" ? address.port : 0,
    refuse: (owner, count) => {
      refusals.set(owner, count);
    },
  };
};
