/**
 * PostBridge publishing worker.
 * Polls the destination publishing queue (publishing_jobs) and publishes due
 * posts. Run with `npm run worker`. This is the reliable server-side scheduler:
 * browser timers are never used for scheduling.
 */
import path from "node:path";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env.local"));
} catch {
  /* .env.local is optional */
}

const POLL_MS = Number(process.env.WORKER_POLL_MS || 5000);
const BATCH = Number(process.env.WORKER_BATCH || 25);

async function main() {
  const { processDueJobs } = await import("../src/lib/publishing/engine");
  const workerId = `worker-${process.pid}`;
  let running = true;
  const stop = () => {
    running = false;
    console.log(`[worker] ${workerId} stopping...`);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  console.log(`[worker] ${workerId} started. Polling every ${POLL_MS} ms, batch ${BATCH}.`);
  while (running) {
    try {
      const summary = await processDueJobs({ limit: BATCH, workerId });
      if (summary.processed > 0) {
        console.log(`[worker] ${new Date().toISOString()} ${JSON.stringify(summary)}`);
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
