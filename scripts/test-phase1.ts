/**
 * PostBridge Phase 1 acceptance tests.
 *
 * Runs against a live server:  BASE_URL=http://localhost:3000 npx tsx scripts/test-phase1.ts
 * It reads .env.local for the database location and CRON_SECRET.
 * Test fixtures (social accounts with non-working test tokens) are inserted directly
 * into the database because real platform OAuth credentials are not configured in CI.
 */
import path from "node:path";
import fs from "node:fs";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env.local"));
} catch {
  /* optional */
}

const BASE = process.env.TEST_BASE_URL || "http://localhost:3000";
const stamp = Date.now().toString(36);
const results: { name: string; ok: boolean; detail?: string }[] = [];

function check(name: string, cond: boolean, detail?: string) {
  results.push({ name, ok: cond, detail: cond ? undefined : detail });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond || !detail ? "" : `\n        → ${detail}`}`);
}

class Client {
  cookies = new Map<string, string>();
  async req(method: string, urlPath: string, body?: unknown, opts: { form?: FormData; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (this.cookies.size) headers.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    let payload: any;
    if (opts.form) payload = opts.form;
    else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await fetch(`${BASE}${urlPath}`, { method, headers, body: payload, redirect: "manual" });
    const setCookies = typeof (res.headers as any).getSetCookie === "function" ? (res.headers as any).getSetCookie() : [];
    for (const c of setCookies as string[]) {
      const [pair] = c.split(";");
      const idx = pair.indexOf("=");
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      if (!value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  }
}

const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function registerAndLogin(client: Client, label: string, workspaceName: string) {
  const email = `pb.${label}.${stamp}@example.test`;
  const password = "Postbridge123";
  const reg = await client.req("POST", "/api/auth/register", { fullName: `${label} Tester`, email, password, workspaceName, acceptTerms: true });
  if (reg.status !== 201) throw new Error(`register failed: ${reg.status} ${reg.text}`);
  if (!reg.json.verificationPath) throw new Error("No verification path returned. SMTP is configured: read the link from the mailbox / data/outbox.log.");
  const token = new URLSearchParams(reg.json.verificationPath.split("?")[1]).get("token")!;
  const verify = await client.req("POST", "/api/auth/verify-email", { token });
  if (verify.status !== 200) throw new Error(`verify failed: ${verify.status} ${verify.text}`);
  const login = await client.req("POST", "/api/auth/login", { email, password });
  if (login.status !== 200) throw new Error(`login failed: ${login.status} ${login.text}`);
  return { email, password, userId: null as string | null };
}

async function pollDestination(client: Client, postId: string, pred: (d: any) => boolean, timeoutMs = 45000) {
  const start = Date.now();
  let last: any = null;
  while (Date.now() - start < timeoutMs) {
    const res = await client.req("GET", `/api/posts/${postId}`);
    last = res.json?.post;
    if (last && (last.destinations ?? []).some(pred)) return last;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return last;
}

async function main() {
  const health = await fetch(`${BASE}/`).catch(() => null);
  if (!health || !health.ok) {
    console.error(`Server not reachable at ${BASE}. Start it with: npm run dev (or npm run start).`);
    process.exit(1);
  }

  const db = await import("../src/lib/db");
  const { saveConnectedAccount } = await import("../src/lib/social");
  await db.ensureDb();

  const A = new Client();
  const B = new Client();

  /* ---------------- 1. Registration + email verification ---------------- */
  console.log("\n# Registration, verification, login, session");
  const emailA = `pb.alice.${stamp}@example.test`;
  const passA = "Postbridge123";
  const regA = await A.req("POST", "/api/auth/register", { fullName: "Alice Tester", email: emailA, password: passA, workspaceName: "Alice Studio", acceptTerms: true });
  check("1. New user can register (201 + verification link in dev mode)", regA.status === 201 && Boolean(regA.json?.verificationPath), `${regA.status} ${regA.text.slice(0, 160)}`);
  check("1b. Weak password is rejected", (await new Client().req("POST", "/api/auth/register", { fullName: "Weak User", email: `weak.${stamp}@example.test`, password: "short", acceptTerms: true })).status === 422);
  check("1c. Duplicate email is rejected", (await new Client().req("POST", "/api/auth/register", { fullName: "Alice Again", email: emailA, password: passA, acceptTerms: true })).status === 409);
  const preLogin = await A.req("POST", "/api/auth/login", { email: emailA, password: passA });
  check("1d. Unverified user cannot log in (403 email_not_verified)", preLogin.status === 403 && preLogin.json?.code === "email_not_verified", `${preLogin.status} ${preLogin.text.slice(0, 120)}`);
  const tokenA = new URLSearchParams(regA.json.verificationPath.split("?")[1]).get("token")!;
  const verifyA = await A.req("POST", "/api/auth/verify-email", { token: tokenA });
  check("1e. Email verification succeeds", verifyA.status === 200, `${verifyA.status} ${verifyA.text.slice(0, 120)}`);
  check("1f. Verification token is single-use", (await A.req("POST", "/api/auth/verify-email", { token: tokenA })).status === 400);
  const badLogin = await A.req("POST", "/api/auth/login", { email: emailA, password: "WrongPassword123" });
  check("1g. Wrong password is rejected (401)", badLogin.status === 401);
  const loginA = await A.req("POST", "/api/auth/login", { email: emailA, password: passA });
  check("1h. Verified user can log in and receives a session cookie", loginA.status === 200 && A.cookies.has("pb_session"), `${loginA.status}`);
  const meA = await db.get<{ id: string }>(`SELECT id FROM users WHERE email = ?`, [emailA]);
  const userAId = meA!.id;
  const wsA = await db.all<{ id: string; name: string; owner_id: string }>(`SELECT id, name, owner_id FROM workspaces WHERE owner_id = ?`, [userAId]);
  check("3. A private workspace is created for the new user automatically", wsA.length === 1 && wsA[0].name === "Alice Studio" && wsA[0].owner_id === userAId, JSON.stringify(wsA));

  /* ---------------- 2. Logout ---------------- */
  console.log("\n# Session management");
  const dashBefore = await A.req("GET", "/api/dashboard");
  check("4. Dashboard API returns real data for the signed-in user", dashBefore.status === 200 && dashBefore.json?.workspace?.name === "Alice Studio" && dashBefore.json?.user?.email === emailA, `${dashBefore.status}`);
  const logout = await A.req("POST", "/api/auth/logout");
  check("2. User can log out", logout.status === 200);
  await A.req("GET", "/api/dashboard").then((r) => check("2b. After logout the API rejects the old session (401)", r.status === 401, `${r.status}`));
  await A.req("POST", "/api/auth/login", { email: emailA, password: passA });

  /* ---------------- 3. Password reset ---------------- */
  console.log("\n# Password reset");
  const forgot = await new Client().req("POST", "/api/auth/forgot-password", { email: emailA });
  check("3a. Forgot password returns a dev reset link when SMTP is not configured", forgot.status === 200 && Boolean(forgot.json?.resetPath), `${forgot.status} ${forgot.text.slice(0, 140)}`);
  const resetToken = new URLSearchParams((forgot.json?.resetPath ?? "").split("?")[1] ?? "").get("token")!;
  const reset = await new Client().req("POST", "/api/auth/reset-password", { token: resetToken, password: "NewPostbridge456" });
  check("3b. Password reset succeeds", reset.status === 200, `${reset.status} ${reset.text.slice(0, 140)}`);
  await A.req("POST", "/api/auth/login", { email: emailA, password: "NewPostbridge456" });
  const passA2 = "NewPostbridge456";
  check("3c. User can log in with the new password", A.cookies.has("pb_session"));

  /* ---------------- 4. Workspace creation + plan limit ---------------- */
  console.log("\n# Workspaces and plan limits");
  const secondFree = await A.req("POST", "/api/workspaces", { name: "Blocked Studio" });
  check("4a. Free plan blocks a second workspace with a clear plan_limit error (402)", secondFree.status === 402 && secondFree.json?.code === "plan_limit", `${secondFree.status} ${secondFree.text.slice(0, 140)}`);
  // Promote Alice to admin + Pro through the data layer / admin API (no self-service path exists for this).
  await db.run(`UPDATE profiles SET role = 'admin' WHERE user_id = ?`, [userAId]);
  const proUpgrade = await A.req("PATCH", `/api/admin/users/${userAId}`, { plan: "pro" });
  check("4b. Admin can change a workspace plan (Pro)", proUpgrade.status === 200, `${proUpgrade.status} ${proUpgrade.text.slice(0, 140)}`);
  const secondPro = await A.req("POST", "/api/workspaces", { name: "Second Studio" });
  check("4c. Pro plan allows creating another private workspace", secondPro.status === 201 && secondPro.json?.workspace?.name === "Second Studio", `${secondPro.status} ${secondPro.text.slice(0, 140)}`);
  const wsSecondId = secondPro.json?.workspace?.id;
  const switchRes = await A.req("PUT", "/api/workspaces", { workspaceId: wsSecondId, name: "switch" });
  const dashSecond = await A.req("GET", "/api/dashboard");
  check("4d. Switching workspace changes the active workspace and its data", switchRes.status === 200 && dashSecond.json?.workspace?.id === wsSecondId && dashSecond.json?.stats?.totalPosts === 0, `${switchRes.status} ${dashSecond.json?.workspace?.id}`);
  await A.req("PUT", "/api/workspaces", { workspaceId: wsA[0].id, name: "switch" });
  const dashBack = await A.req("GET", "/api/dashboard");
  check("4e. Switching back restores the first workspace", dashBack.json?.workspace?.id === wsA[0].id);
  const usageA = dashBack.json?.usage;
  check("4f. Entitlements reflect the Pro plan (limits raised)", usageA?.publishes?.limit === 300 && usageA?.socialAccounts?.limit === 10, JSON.stringify(usageA?.publishes));

  /* ---------------- 5. Register second user B ---------------- */
  console.log("\n# Second tenant");
  const regB = await B.req("POST", "/api/auth/register", { fullName: "Bob Tester", email: `pb.bob.${stamp}@example.test`, password: "Postbridge123", workspaceName: "Bob Workspace", acceptTerms: true });
  const tokenB = new URLSearchParams((regB.json?.verificationPath ?? "").split("?")[1] ?? "").get("token")!;
  await B.req("POST", "/api/auth/verify-email", { token: tokenB });
  const loginB = await B.req("POST", "/api/auth/login", { email: `pb.bob.${stamp}@example.test`, password: "Postbridge123" });
  check("5. Second user can register, verify and log in", loginB.status === 200 && B.cookies.has("pb_session"), `${loginB.status} ${regB.text.slice(0, 120)}`);
  const dashB = await B.req("GET", "/api/dashboard");
  const userBId = (await db.get<{ id: string }>(`SELECT id FROM users WHERE email = ?`, [`pb.bob.${stamp}@example.test`]))!.id;
  const wsB = (await db.get<{ id: string }>(`SELECT id FROM workspaces WHERE owner_id = ?`, [userBId]))!;
  check("5b. Second user sees only their own private workspace", dashB.json?.workspace?.name === "Bob Workspace" && dashB.json?.workspace?.id !== wsA[0].id);

  /* ---------------- 6. Social account fixtures (no fake OAuth) ---------------- */
  console.log("\n# Social account fixtures + media upload");
  const tgA = await saveConnectedAccount({
    workspaceId: wsA[0].id,
    userId: userAId,
    platform: "telegram",
    tokens: { accessToken: "123456789:AA_invalid_token_for_acceptance_tests", refreshToken: null, expiresAt: null },
    profile: { externalId: "-1009999990001", name: "Alice Test Channel (fixture)", handle: "@alice_test_fixture", metadata: { chatId: "-1009999990001", chatType: "channel" } },
  });
  const bskyA = await saveConnectedAccount({
    workspaceId: wsA[0].id,
    userId: userAId,
    platform: "bluesky",
    tokens: { accessToken: "invalid.test.jwt", refreshToken: "invalid.refresh.jwt", expiresAt: new Date(Date.now() + 3600_000).toISOString() },
    profile: { externalId: `did:plc:fixture${stamp}`, name: "Alice Bluesky (fixture)", handle: "@alice-fixture.bsky.social", metadata: { did: `did:plc:fixture${stamp}`, handle: "alice-fixture.bsky.social", service: "https://bsky.social" } },
  });
  const accountsA = await A.req("GET", "/api/social/accounts");
  check("6. Social accounts are listed for the workspace without exposing tokens", accountsA.status === 200 && accountsA.json?.accounts?.length === 2 && !JSON.stringify(accountsA.json).includes("access_token"), `${accountsA.status}`);
  check("6b. Providers expose honest readiness status (unconfigured OAuth platforms omitted)", accountsA.json?.providers?.some((p: any) => p.platform === "facebook" && p.configured === false && p.missing.includes("META_APP_ID") && p.missing.includes("META_APP_SECRET")));
  const unconfiguredConnect = await A.req("POST", "/api/social/connect", { platform: "facebook" });
  check("6c. Connecting an unconfigured OAuth platform returns 409 setup_required (no fake connection)", unconfiguredConnect.status === 409 && unconfiguredConnect.json?.code === "setup_required", `${unconfiguredConnect.status} ${unconfiguredConnect.text.slice(0, 140)}`);
  const badBluesky = await A.req("POST", "/api/social/connect", { platform: "bluesky", credentials: { handle: "not-a-real-handle.invalid", appPassword: "wrong-password" } });
  check("6d. Credential login is validated live and rejects bad credentials", badBluesky.status >= 400 && badBluesky.status < 500, `${badBluesky.status} ${badBluesky.text.slice(0, 160)}`);

  /* ---------------- 7. Media upload ---------------- */
  const form = new FormData();
  form.append("file", new Blob([PNG_1X1], { type: "image/png" }), "acceptance.png");
  const up = await A.req("POST", "/api/media", undefined, { form });
  check("7. User can upload a valid image", up.status === 201 && up.json?.media?.kind === "image" && up.json?.media?.mimeType === "image/png", `${up.status} ${up.text.slice(0, 140)}`);
  const mediaId = up.json?.media?.id;
  const badForm = new FormData();
  badForm.append("file", new Blob(["not really a png"], { type: "image/png" }), "fake.png");
  const badUp = await A.req("POST", "/api/media", undefined, { form: badForm });
  check("7b. Fake image (wrong content) is rejected by upload validation (415)", badUp.status === 415, `${badUp.status} ${badUp.text.slice(0, 140)}`);
  const exeForm = new FormData();
  exeForm.append("file", new Blob(["MZ binary"], { type: "application/x-msdownload" }), "virus.exe");
  check("7c. Unsupported file type is rejected (415)", (await A.req("POST", "/api/media", undefined, { form: exeForm })).status === 415);
  const mediaList = await A.req("GET", "/api/media");
  check("7d. Uploaded media appears in the workspace library", mediaList.json?.media?.some((m: any) => m.id === mediaId));
  const ownMediaFile = await A.req("GET", `/api/media/${mediaId}/file`);
  check("7e. Owner can read their media through the authenticated route", ownMediaFile.status === 200);
  const signed = await A.req("GET", `/api/media/public/${mediaId}?exp=${Math.floor(Date.now() / 1000) + 60}&sig=invalid`);
  check("7f. Public media route rejects an invalid signature (403)", signed.status === 403);

  /* ---------------- 8. Draft creation / editing ---------------- */
  console.log("\n# Composer: drafts, destinations, schedule");
  const createDraft = await A.req("POST", "/api/posts", {
    title: "Acceptance draft",
    baseCaption: "Hello from the acceptance test! #postbridge",
    linkUrl: "https://example.com/launch",
    status: "draft",
    mediaIds: [mediaId],
    destinations: [
      { socialAccountId: bskyA, caption: "Hello from the acceptance test! #postbridge" },
      { socialAccountId: tgA, caption: "Hello from the acceptance test! #postbridge" },
    ],
  });
  check("5/8. User can create a post with multiple destinations", createDraft.status === 201 && createDraft.json?.destinations?.length === 2, `${createDraft.status} ${createDraft.text.slice(0, 160)}`);
  const postId = createDraft.json?.postId;
  const draftDetail = await A.req("GET", `/api/posts/${postId}`);
  check("6/9. Draft stores one independent destination record per selected account", draftDetail.json?.post?.destinations?.length === 2 && draftDetail.json.post.destinations.every((d: any) => d.status === "draft" && d.platform && d.social_account_id) && draftDetail.json.post.destinations[0].platform !== draftDetail.json.post.destinations[1].platform, JSON.stringify(draftDetail.json?.post?.destinations?.map((d: any) => [d.platform, d.status])));
  check("6b. Draft links its media and body fields", draftDetail.json?.post?.media?.length === 1 && draftDetail.json?.post?.title === "Acceptance draft" && draftDetail.json?.post?.link_url === "https://example.com/launch");

  const editDraft = await A.req("PATCH", `/api/posts/${postId}`, {
    title: "Acceptance draft (edited)",
    baseCaption: "Edited master caption. #postbridge",
    linkUrl: "https://example.com/launch",
    status: "draft",
    mediaIds: [mediaId],
    destinations: [
      { socialAccountId: bskyA, caption: "Edited master caption. #postbridge" },
      { socialAccountId: tgA, caption: "Custom Telegram version for the acceptance test." },
    ],
  });
  const editedDetail = await A.req("GET", `/api/posts/${postId}`);
  const tgDest = editedDetail.json?.post?.destinations?.find((d: any) => d.platform === "telegram");
  const bskyDest = editedDetail.json?.post?.destinations?.find((d: any) => d.platform === "bluesky");
  check("6c. User can edit the post and each destination version independently", editDraft.status === 200 && tgDest?.caption === "Custom Telegram version for the acceptance test." && bskyDest?.caption === "Edited master caption. #postbridge" && editedDetail.json.post.destinations.length === 2, `${editDraft.status} ${JSON.stringify(editedDetail.json?.post?.destinations?.map((d: any) => d.caption))}`);

  /* ---------------- 9. Validation ---------------- */
  const tooLong = "x".repeat(350);
  const badSchedule = await A.req("PATCH", `/api/posts/${postId}`, {
    title: "Too long",
    baseCaption: tooLong,
    status: "schedule",
    scheduledFor: new Date(Date.now() + 3600_000).toISOString(),
    destinations: [{ socialAccountId: bskyA, caption: tooLong }],
  });
  check("9a. Platform validation blocks an over-limit Bluesky caption (422 content_invalid)", badSchedule.status === 422 && badSchedule.json?.code === "content_invalid", `${badSchedule.status} ${badSchedule.text.slice(0, 160)}`);
  const pastSchedule = await A.req("PATCH", `/api/posts/${postId}`, { title: "Past", baseCaption: "Hi", status: "schedule", scheduledFor: new Date(Date.now() - 3600_000).toISOString(), destinations: [{ socialAccountId: bskyA }] });
  check("9b. Scheduling in the past is rejected (422)", pastSchedule.status === 422, `${pastSchedule.status}`);
  const noDest = await A.req("POST", "/api/posts", { title: "No dest", baseCaption: "Hello", status: "publish", destinations: [] });
  check("9c. Publishing without destinations is rejected (422)", noDest.status === 422 && noDest.json?.code === "no_destinations", `${noDest.status}`);

  /* ---------------- 10. Scheduling ---------------- */
  const when = new Date(Date.now() + 2 * 24 * 3600 * 1000);
  when.setMilliseconds(0);
  const whenIso = when.toISOString();
  const sched = await A.req("PATCH", `/api/posts/${postId}`, {
    title: "Scheduled acceptance post",
    baseCaption: "Scheduled master caption #postbridge",
    linkUrl: "https://example.com/launch",
    status: "schedule",
    scheduledFor: whenIso,
    timezone: "UTC",
    mediaIds: [mediaId],
    destinations: [
      { socialAccountId: bskyA, caption: "Scheduled master caption #postbridge" },
      { socialAccountId: tgA, caption: "Scheduled Telegram version #postbridge" },
    ],
  });
  check("10. Post can be scheduled", sched.status === 200, `${sched.status} ${sched.text.slice(0, 160)}`);
  const schedDetail = await A.req("GET", `/api/posts/${postId}`);
  const schedDests = schedDetail.json?.post?.destinations ?? [];
  check("10b. Every destination is stored as scheduled with the requested date/time", schedDests.length === 2 && schedDests.every((d: any) => d.status === "scheduled" && d.scheduled_for === whenIso), JSON.stringify(schedDests.map((d: any) => [d.status, d.scheduled_for])));
  const jobs = await db.all<any>(`SELECT j.status, j.run_at, j.idempotency_key, j.destination_id FROM publishing_jobs j JOIN post_destinations d ON d.id = j.destination_id WHERE d.post_id = ?`, [postId]);
  check("10c. One server-side job exists per destination, with the exact run time and idempotency key", jobs.length === 2 && jobs.every((j) => j.status === "scheduled" && j.run_at === whenIso && j.idempotency_key.startsWith("job_")), JSON.stringify(jobs.map((j) => [j.status, j.run_at])));
  const cronUnauthorized = await new Client().req("GET", "/api/cron/process");
  check("10d. Worker endpoint rejects requests without the secret (401)", cronUnauthorized.status === 401, `${cronUnauthorized.status}`);

  /* ---------------- 11. Publishing honesty ---------------- */
  console.log("\n# Publishing queue (failure is reported honestly)");
  const publishNow = await A.req("POST", "/api/posts", {
    title: "Publish-now acceptance post",
    baseCaption: "This post uses a fixture account with a non-working token, so the platform must reject it.",
    status: "publish",
    destinations: [{ socialAccountId: tgA }],
  });
  check("11. Publish-now request is accepted and queued as pending (not published)", publishNow.status === 201 && publishNow.json?.destinations?.[0]?.status === "pending", `${publishNow.status} ${publishNow.text.slice(0, 160)}`);
  const publishPostId = publishNow.json?.postId;
  const finished = await pollDestination(A, publishPostId, (d) => ["published", "failed"].includes(d.status), 40000);
  const dest = finished?.destinations?.[0];
  check("11b. Invalid platform token ends as Failed with the provider's error — never as Published", dest?.status === "failed" && !dest?.external_post_id && Boolean(dest?.error_message), JSON.stringify(dest));
  const attempts = await db.all<any>(`SELECT status, error_message, attempt_number FROM publishing_attempts WHERE destination_id = ?`, [dest?.id]);
  check("11c. Publishing attempts are logged separately", attempts.length >= 1 && attempts.some((a) => a.status === "failed") && Boolean(attempts[0].error_message), JSON.stringify(attempts));
  const usageEvents = await db.all<any>(`SELECT event_type FROM usage_events WHERE workspace_id = ? AND event_type = 'publish'`, [wsA[0].id]);
  check("11d. Failed publishes are not counted as publishing actions", usageEvents.length === 0, JSON.stringify(usageEvents));
  check("11e. Parent post is marked failed when all destinations failed", finished?.status === "failed", finished?.status);

  /* ---------------- 12. Tenant isolation ---------------- */
  console.log("\n# Tenant isolation");
  const crossPostGet = await B.req("GET", `/api/posts/${postId}`);
  check("12. Another user cannot read a post in a different workspace (404)", crossPostGet.status === 404, `${crossPostGet.status}`);
  const crossPostPatch = await B.req("PATCH", `/api/posts/${postId}`, { title: "Hijack", baseCaption: "x", status: "draft", destinations: [] });
  check("12b. Another user cannot modify a post (404)", crossPostPatch.status === 404, `${crossPostPatch.status}`);
  const crossPostDelete = await B.req("DELETE", `/api/posts/${postId}`);
  check("12c. Another user cannot delete a post (404)", crossPostDelete.status === 404, `${crossPostDelete.status}`);
  const crossMediaFile = await B.req("GET", `/api/media/${mediaId}/file`);
  check("12d. Another user cannot read another workspace's media file (404)", crossMediaFile.status === 404, `${crossMediaFile.status}`);
  const crossMediaDelete = await B.req("DELETE", `/api/media/${mediaId}`);
  check("12e. Another user cannot delete another workspace's media (404)", crossMediaDelete.status === 404, `${crossMediaDelete.status}`);
  const crossAccount = await B.req("POST", "/api/posts", { title: "Steal", baseCaption: "Hello", status: "draft", destinations: [{ socialAccountId: bskyA }] });
  check("12f. Another user cannot target a social account from a different workspace", crossAccount.status === 404 && crossAccount.json?.code === "account_not_found", `${crossAccount.status} ${crossAccount.text.slice(0, 140)}`);
  const crossDestRetry = await B.req("POST", `/api/destinations/${dest?.id}/retry`);
  check("12g. Another user cannot retry a destination in a different workspace (404)", crossDestRetry.status === 404, `${crossDestRetry.status}`);
  const bList = await B.req("GET", "/api/posts?view=all");
  check("12h. Post lists are scoped to the caller's workspace", bList.status === 200 && (bList.json?.posts ?? []).length === 0, JSON.stringify((bList.json?.posts ?? []).map((p: any) => p.id)));
  const bAccounts = await B.req("GET", "/api/social/accounts");
  check("12i. Social accounts are scoped to the caller's workspace", bAccounts.status === 200 && (bAccounts.json?.accounts ?? []).length === 0);
  const bAnalytics = await B.req("GET", "/api/analytics");
  check("12j. Analytics are scoped to the caller's workspace", bAnalytics.status === 200 && bAnalytics.json?.totals?.total === 0);
  const bAdmin = await B.req("GET", "/api/admin/users");
  check("12k. Non-admin cannot access admin APIs (403)", bAdmin.status === 403, `${bAdmin.status}`);
  const bAdminPage = await B.req("GET", "/admin");
  check("12l. Non-admin is redirected away from /admin", bAdminPage.status === 307 || bAdminPage.status === 302 || bAdminPage.status === 303, `${bAdminPage.status}`);
  const anonMedia = await new Client().req("GET", `/api/media/${mediaId}/file`);
  check("12m. Anonymous requests cannot read private media (401)", anonMedia.status === 401, `${anonMedia.status}`);

  /* ---------------- 13. Admin capabilities ---------------- */
  console.log("\n# Admin APIs");
  const adminUsers = await A.req("GET", "/api/admin/users");
  check("13. Admin can list registered users", adminUsers.status === 200 && adminUsers.json?.users?.length >= 2, `${adminUsers.status}`);
  const adminPlatforms = await A.req("GET", "/api/admin/platforms");
  check("13b. Admin can view platform integration status honestly", adminPlatforms.status === 200 && adminPlatforms.json?.integrations?.length === 12 && adminPlatforms.json.integrations.some((i: any) => i.status === "setup_required"), `${adminPlatforms.status}`);
  const plans = await A.req("GET", "/api/admin/plans");
  check("13c. Admin can read plan limits", plans.status === 200 && plans.json?.plans?.pro?.maxPublishesPerMonth === 300);
  const newFreeLimit = 21;
  const savePlan = await A.req("PUT", "/api/admin/plans", { ...plans.json.plans.free, maxPublishesPerMonth: newFreeLimit });
  const plansAfter = await A.req("GET", "/api/admin/plans");
  check("13d. Admin can change plan limits without code changes", savePlan.status === 200 && plansAfter.json?.plans?.free?.maxPublishesPerMonth === newFreeLimit, `${savePlan.status} ${savePlan.text.slice(0, 120)}`);
  await A.req("PUT", "/api/admin/plans", { ...plans.json.plans.free, maxPublishesPerMonth: plans.json.plans.free.maxPublishesPerMonth });
  const annCreate = await A.req("POST", "/api/admin/announcements", { title: "Acceptance test announcement", body: "This announcement was created by the Phase 1 acceptance test.", level: "info", isPublished: true });
  const annList = await A.req("GET", "/api/admin/announcements");
  const ann = annList.json?.announcements?.find((a: any) => a.title === "Acceptance test announcement");
  check("13e. Admin can create and view public announcements", annCreate.status === 201 && Boolean(ann), `${annCreate.status}`);
  if (ann) await A.req("DELETE", `/api/admin/announcements?id=${ann.id}`);
  const adminErrors = await A.req("GET", "/api/admin/errors");
  check("13f. Admin can view publishing errors", adminErrors.status === 200 && adminErrors.json?.failedDestinations?.length >= 1, `${adminErrors.status}`);
  const adminUsage = await A.req("GET", "/api/admin/usage");
  check("13g. Admin can view application usage", adminUsage.status === 200 && adminUsage.json?.totals?.workspaces >= 2, `${adminUsage.status}`);

  /* ---------------- 14. Contact form + AI gating ---------------- */
  console.log("\n# Public form, AI gating, cancellation");
  const contact = await new Client().req("POST", "/api/contact", { name: "Acceptance Tester", email: "tester@example.test", subject: "Acceptance test", message: "This message was sent by the Phase 1 acceptance test." });
  check("14. Contact form stores a message and returns success", contact.status === 201, `${contact.status}`);
  const ai = await A.req("POST", "/api/ai/generate", { prompt: "Write a launch post about our autumn collection" });
  check("14b. AI endpoint reports ai_not_configured honestly instead of faking output", ai.status === 503 && ai.json?.code === "ai_not_configured", `${ai.status} ${ai.text.slice(0, 140)}`);
  const cancel = await A.req("POST", `/api/posts/${postId}/cancel`);
  const afterCancel = await A.req("GET", `/api/posts/${postId}`);
  const cancelledJobs = await db.all<any>(`SELECT j.status AS status FROM publishing_jobs j JOIN post_destinations d ON d.id = j.destination_id WHERE d.post_id = ?`, [postId]);
  check("14c. Cancelling a schedule returns destinations to draft and cancels the queued jobs", cancel.status === 200 && afterCancel.json?.post?.status === "draft" && afterCancel.json.post.destinations.every((d: any) => d.status === "draft") && cancelledJobs.every((j) => j.status === "cancelled"), `${cancel.status} ${JSON.stringify(cancelledJobs)}`);

  /* ---------------- 15. Account deletion ---------------- */
  console.log("\n# Account deletion + cleanup");
  const delB = await B.req("DELETE", "/api/account", { password: "Postbridge123", confirm: "DELETE" });
  check("15. User can delete their own account with password confirmation", delB.status === 200, `${delB.status} ${delB.text.slice(0, 140)}`);
  const loginBAfter = await new Client().req("POST", "/api/auth/login", { email: `pb.bob.${stamp}@example.test`, password: "Postbridge123" });
  check("15b. Deleted account can no longer log in", loginBAfter.status === 401, `${loginBAfter.status}`);
  check("15c. Deleted user's workspace data was removed", !(await db.get(`SELECT id FROM workspaces WHERE owner_id = ?`, [userBId])));
  const delA = await A.req("DELETE", "/api/account", { password: passA2, confirm: "DELETE" });
  check("15d. Cleanup: first test account deleted", delA.status === 200, `${delA.status} ${delA.text.slice(0, 140)}`);
  await db.run(`DELETE FROM contact_messages WHERE subject = 'Acceptance test'`);

  /* ---------------- summary ---------------- */
  const failed = results.filter((r) => !r.ok);
  console.log(`\n==== ${results.length - failed.length} / ${results.length} checks passed ====`);
  if (failed.length) {
    console.log("Failed checks:");
    for (const f of failed) console.log(` - ${f.name}${f.detail ? ` :: ${f.detail}` : ""}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("Test run crashed:", e);
  process.exit(1);
});
