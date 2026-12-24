import { validateEnvironment } from "./environment.ts";
import { copyApiTemplate } from "./files/file-copy-manager.ts";
import { VersionManager } from "./version-manager.ts";

async function main(): Promise<void> {
  console.log("🚀 Starting VitNode version bump and file copy process...");
  const env = validateEnvironment();

  copyApiTemplate(env.WORKSPACE);

  const versionManager = new VersionManager(env);
  await versionManager.init();

  console.log("✔ Process completed successfully! 🎉");
}

main().catch(error => {
  console.error("❌ Process failed:", error);
  process.exit(1);
});
