import path from "node:path";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env.local"));
} catch {
  /* optional */
}

async function main() {
  const { ensureDb, all, dataDir, isCloudRuntime } = await import("../src/lib/db");
  await ensureDb();
  const tables = await all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`);
  const where = isCloudRuntime() ? "Cloudflare D1 binding DB" : dataDir();
  console.log(`Database ready in ${where}. Tables (${tables.length}): ${tables.map((t) => t.name).join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
