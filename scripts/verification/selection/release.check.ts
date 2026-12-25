/** Checks what may reach npm, without npm: part of `bun run verify:self`. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  publishedProblems,
  readVerifiedCandidate,
} from "../../publish/verified-candidate.ts";
import { newestReceipts } from "./commands.ts";

const ORDER = ["@vitnode/api", "create-vitnode-app"];
const folders: string[] = [];

const candidate = (version = "1.0.0") => {
  const directory = mkdtempSync(join(tmpdir(), "vitnode-release-"));
  folders.push(directory);
  const packages = ORDER.map((name, index) => {
    const filename = `${String(index)}.tgz`;
    writeFileSync(join(directory, filename), name);

    return {
      filename,
      integrity: `sha512-${createHash("sha512").update(name).digest("base64")}`,
      name,
    };
  });
  const manifest = JSON.stringify({
    packages,
    source: { dirty: false },
    target: { version },
  });
  writeFileSync(join(directory, "candidate.json"), manifest);

  return {
    digest: createHash("sha256").update(manifest).digest("hex"),
    directory,
    order: ORDER,
    version: "1.0.0",
  };
};

describe("release", () => {
  afterEach(() => {
    folders.splice(0).forEach(folder => {
      rmSync(folder, { force: true, recursive: true });
    });
  });

  it("accepts exactly the verified tarballs, the scaffold last", () => {
    const { packed, problems } = readVerifiedCandidate(candidate());
    assert.deepEqual(problems, []);
    assert.deepEqual(
      packed.map(({ name }) => name),
      ORDER,
    );
  });

  it("refuses another manifest, tarball, version or package list", () => {
    const refused = (
      change: (run: ReturnType<typeof candidate>) => object | void,
    ) => {
      const run = candidate();
      const { problems } = readVerifiedCandidate({
        ...run,
        ...change(run),
      });
      assert.equal(problems.length, 1, problems.join());
    };
    refused(() => ({ digest: "" }));
    refused(() => ({ digest: "0".repeat(64) }));
    refused(({ directory }) => {
      writeFileSync(join(directory, "0.tgz"), "changed");
    });
    refused(({ directory }) => {
      rmSync(join(directory, "1.tgz"));
    });
    refused(() => ({ version: "1.0.1" }));
    refused(() => ({ order: [...ORDER, "@vitnode/core"] }));
    refused(() => ({ directory: "/nowhere" }));
  });

  it("repeats a release only over the same bytes", () => {
    const { packed } = readVerifiedCandidate(candidate());
    const [{ integrity, name }] = packed;
    assert.deepEqual(publishedProblems(packed, new Map()), []);
    assert.deepEqual(
      publishedProblems(packed, new Map([[name, integrity]])),
      [],
    );
    assert.equal(
      publishedProblems(packed, new Map([[name, "sha512-other"]])).length,
      1,
    );
  });

  it("never publishes a checkout that was not verified", () => {
    const root = resolve(__dirname, "../../..");
    const { status, stderr } = spawnSync(
      join(root, "node_modules/.bin/tsx"),
      ["scripts/publish/publish-packages.ts", "--tag", "canary"],
      // No npm on the PATH: it has to refuse before it would need one.
      {
        cwd: root,
        encoding: "utf8",
        env: { PATH: join(process.execPath, "..") },
      },
    );
    assert.equal(status, 1);
    assert.match(stderr, /Only a verified candidate can be published/);
  });

  it("keeps npm credentials out of every job that runs packages", () => {
    const workflows = resolve(__dirname, "../../../.github/workflows");
    const verify = readFileSync(join(workflows, "verify-full.yml"), "utf8");
    const release = readFileSync(join(workflows, "bump_publish.yml"), "utf8");
    assert.doesNotMatch(verify, /secrets\.|id-token|: write/);
    assert.doesNotMatch(release, /secrets: inherit/);
    assert.equal(release.split("secrets.NPM_TOKEN").length, 2);
  });
});

describe("receipts", () => {
  it("count the newest attempt of each part", () => {
    assert.deepEqual(
      newestReceipts([
        "receipt-1-shard-1",
        "receipt-1-shard-2",
        "receipt-2-shard-2",
        "receipt-10-upgrade",
        "receipt-9-upgrade",
        "candidate",
      ]),
      [
        { folder: "receipt-1-shard-1", part: "shard-1" },
        { folder: "receipt-2-shard-2", part: "shard-2" },
        { folder: "receipt-10-upgrade", part: "upgrade" },
      ],
    );
  });
});
