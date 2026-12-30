import path from "node:path";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env.local"));
} catch {
  /* optional */
}

async function main() {
  const { getDb, all, dataDir } = await import("../src/lib/db");
  getDb();
  const tables = all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`);
  console.log(`Database ready in ${dataDir()}. Tables (${tables.length}): ${tables.map((t) => t.name).join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
