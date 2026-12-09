import { validateEnvironment } from "./environment.ts";
import { VersionManager } from "./version-manager.ts";

// Second half of a release: `bun run release` bumped the versions, the
// workflow built the plugins, and this commits and pushes the result together
// with the generated files the builds rewrote.
async function main(): Promise<void> {
  await new VersionManager(validateEnvironment()).commit();
  console.log("✔ Version commit completed");
}

main().catch(error => {
  console.error("❌ Version commit failed:", error);
  process.exit(1);
});
