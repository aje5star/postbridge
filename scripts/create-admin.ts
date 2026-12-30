/**
 * Promote an existing user to administrator:
 *   npx tsx scripts/create-admin.ts you@example.com
 * (or with --create to also create a verified account with a printed password)
 */
import path from "node:path";
import crypto from "node:crypto";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env.local"));
} catch {
  /* optional */
}

async function main() {
  const args = process.argv.slice(2);
  const flags = args.filter((a) => a.startsWith("--"));
  const positional = args.filter((a) => !a.startsWith("--"));
  const email = (positional[0] || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!email) {
    console.error("Usage: npx tsx scripts/create-admin.ts <email> [--create]");
    process.exit(1);
  }
  const { get, run, nowIso } = await import("../src/lib/db");
  const { createUserAccount, createWorkspaceForUser } = await import("../src/lib/accounts");
  const { newId } = await import("../src/lib/crypto");

  let user = get<{ id: string; email: string }>(`SELECT id, email FROM users WHERE email = ?`, [email]);
  if (!user && flags.includes("--create")) {
    const password = process.env.ADMIN_PASSWORD || `Pb-${crypto.randomBytes(9).toString("base64url")}!7a`;
    const created = createUserAccount({ fullName: "Administrator", email, password, workspaceName: "PostBridge Admin" });
    run(`UPDATE users SET email_verified_at = ? WHERE id = ?`, [nowIso(), created.userId]);
    user = { id: created.userId, email };
    console.log(`Created admin account ${email} with password: ${password}`);
  }
  if (!user) {
    console.error(`No user found for ${email}. Register in the app first, or pass --create.`);
    process.exit(1);
  }
  run(`UPDATE profiles SET role = 'admin', updated_at = ? WHERE user_id = ?`, [nowIso(), user.id]);
  const ws = get<{ id: string }>(`SELECT id FROM workspaces WHERE owner_id = ? ORDER BY created_at ASC LIMIT 1`, [user.id]);
  if (ws) {
    run(`UPDATE workspaces SET plan = 'pro', updated_at = ? WHERE id = ?`, [nowIso(), ws.id]);
    run(
      `INSERT INTO subscriptions (id, workspace_id, plan, status, updated_at) VALUES (?, ?, 'pro', 'active', ?)
       ON CONFLICT(workspace_id) DO UPDATE SET plan = 'pro', status = 'active', updated_at = excluded.updated_at`,
      [newId("sub"), ws.id, nowIso()]
    );
  }
  console.log(`${email} is now an administrator${ws ? " and their workspace is on the Pro plan" : ""}. Log in at /login and open /admin.`);
  void createWorkspaceForUser;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
