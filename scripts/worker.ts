/**
 * PostBridge publishing worker.
 * Calls the server-side cron endpoint POST /api/cron/process with CRON_SECRET, so the
 * publishing queue runs through the same HTTP path on every host (Workers, containers, VMs).
 * Run with `npm run worker` for a local or self-hosted server, or point any external
 * scheduler at <APP_URL>/api/cron/process with the CRON_SECRET bearer token.
 */
import path from "node:path";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env.local"));
} catch {
  /* .env.local is optional */
}

const POLL_MS = Number(process.env.WORKER_POLL_MS || 5000);
const BASE = (process.env.WORKER_BASE_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const SECRET = process.env.CRON_SECRET || "";

async function main() {
  if (!SECRET) {
    console.error("[worker] CRON_SECRET is not set. Add it to the environment first.");
    process.exit(1);
  }
  let running = true;
  const stop = () => {
    running = false;
    console.log("[worker] stopping...");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  console.log(`[worker] calling ${BASE}/api/cron/process every ${POLL_MS} ms`);
  while (running) {
    try {
      const res = await fetch(`${BASE}/api/cron/process`, {
        method: "POST",
        headers: { Authorization: `Bearer ${SECRET}` },
      });
      if (res.ok) {
        const summary = await res.json().catch(() => null);
        if (summary?.processed > 0) {
          console.log(`[worker] ${new Date().toISOString()} ${JSON.stringify(summary)}`);
        }
      } else {
        console.error(`[worker] cron endpoint returned ${res.status}`);
      }
    } catch (e) {
      console.error("[worker] poll failed:", e);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

main().catch((e) => {
  console.error("[worker] fatal:", e);
  process.exit(1);
});
