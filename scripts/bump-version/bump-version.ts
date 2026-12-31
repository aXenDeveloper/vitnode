import { validateEnvironment } from "./environment.ts";
import { copyApiTemplate } from "./files/file-copy-manager.ts";
import { VersionManager } from "./version-manager.ts";

async function main(): Promise<void> {
  const env = validateEnvironment();

  copyApiTemplate(env.WORKSPACE);

  const versionManager = new VersionManager(env);
  await versionManager.init();
}

main().catch(error => {
  console.error("❌ Process failed:", error);
  process.exit(1);
});
