/**
 * Live Bluesky verification.
 *
 * Connects a real Bluesky account through the PostBridge API, publishes a real
 * post, waits for the worker to store the platform post ID, then reads the post
 * back from Bluesky's public API. The throw-away PostBridge user is deleted at
 * the end. The published Bluesky post is not deleted.
 *
 * Required environment (for example from .env.local or Freebuff project secrets):
 *   BLUESKY_HANDLE         your handle, for example you.bsky.social
 *   BLUESKY_APP_PASSWORD   an app password from Bluesky Settings -> App passwords
 *
 * Run:  npm run verify:bluesky
 */
import path from "node:path";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env.local"));
} catch {
  /* .env.local is optional when the values come from the environment */
}

const BASE = (process.env.LIVE_BASE_URL || process.env.TEST_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const BLUESKY_SERVICE = (process.env.BLUESKY_SERVICE || "https://bsky.social").replace(/\/$/, "");
const USER_AGENT = "PostBridge/1.0 live verification";
const handle = (process.env.BLUESKY_HANDLE ?? "").trim().replace(/^@/, "");
const appPassword = (process.env.BLUESKY_APP_PASSWORD ?? "").trim();
const stamp = Date.now().toString(36);
const testEmail = `pb.live.bsky.${stamp}@example.test`;
const testPassword = "Postbridge-Live-2026";

const results: { name: string; ok: boolean; detail?: string }[] = [];

function check(name: string, cond: boolean, detail?: string) {
  results.push({ name, ok: cond, detail: cond ? undefined : detail });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond || !detail ? "" : `\n        -> ${detail}`}`);
}

class Client {
  cookies = new Map<string, string>();

  async req(method: string, urlPath: string, body?: unknown) {
    const headers: Record<string, string> = {};
    if (this.cookies.size) headers.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    let payload: string | undefined;
    if (body !== undefined) {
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

async function pollDestination(client: Client, postId: string, timeoutMs = 60000) {
  const start = Date.now();
  let last: any = null;
  while (Date.now() - start < timeoutMs) {
    const res = await client.req("GET", `/api/posts/${postId}`);
    last = res.json?.post;
    const dest = last?.destinations?.[0];
    if (dest && ["published", "failed"].includes(dest.status)) return dest;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return last?.destinations?.[0] ?? null;
}

async function publicPostCheck(externalPostId: string) {
  const match = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(externalPostId);
  if (!match) return { ok: false, detail: `Unexpected post ID format: ${externalPostId}` };
  const [, repo, collection, rkey] = match;
  const url = `${BLUESKY_SERVICE}/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(repo)}&collection=${encodeURIComponent(collection)}&rkey=${encodeURIComponent(rkey)}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, detail: res.ok ? undefined : `getRecord returned ${res.status}`, data };
}

async function main() {
  if (!handle || !appPassword) {
    console.error("Missing BLUESKY_HANDLE or BLUESKY_APP_PASSWORD.");
    console.error("Save both as project secrets (or in .env.local), then run: npm run verify:bluesky");
    process.exit(2);
  }

  const health = await fetch(`${BASE}/`).catch(() => null);
  if (!health || !health.ok) {
    console.error(`Server not reachable at ${BASE}. Start it with: npm run start`);
    process.exit(2);
  }

  const client = new Client();
  let loggedIn = false;

  try {
    console.log(`# Live Bluesky publish check against ${BASE}`);

    /* 1. Create and verify a throw-away PostBridge user. */
    const reg = await client.req("POST", "/api/auth/register", {
      fullName: "Live Bluesky Check",
      email: testEmail,
      password: testPassword,
      workspaceName: "Live Bluesky Check",
      acceptTerms: true,
    });
    if (reg.status !== 201) throw new Error(`Register failed: ${reg.status} ${reg.text.slice(0, 200)}`);
    if (!reg.json?.verificationPath) {
      throw new Error("No dev verification link was returned. SMTP is configured; run this check with SMTP unset or verify the email manually.");
    }
    const token = new URLSearchParams(reg.json.verificationPath.split("?")[1]).get("token");
    const verify = await client.req("POST", "/api/auth/verify-email", { token });
    if (verify.status !== 200) throw new Error(`Email verification failed: ${verify.status}`);
    const login = await client.req("POST", "/api/auth/login", { email: testEmail, password: testPassword });
    if (login.status !== 200) throw new Error(`Login failed: ${login.status}`);
    loggedIn = true;

    /* 2. Confirm the provider is ready and connect the real account. */
    const before = await client.req("GET", "/api/social/accounts");
    const provider = (before.json?.providers ?? []).find((p: any) => p.platform === "bluesky");
    check("Bluesky provider is ready on the server", before.status === 200 && provider?.configured === true, JSON.stringify(provider));

    const connect = await client.req("POST", "/api/social/connect", {
      platform: "bluesky",
      credentials: { handle, appPassword },
    });
    check("Real Bluesky credentials connect and return an account ID", connect.status === 201 && Boolean(connect.json?.accountId), `${connect.status} ${connect.text.slice(0, 240)}`);
    if (connect.status !== 201) return;
    const accountId = connect.json.accountId as string;

    const accounts = await client.req("GET", "/api/social/accounts");
    const account = (accounts.json?.accounts ?? []).find((a: any) => a.id === accountId);
    check("Connected account is stored without exposing tokens", account?.platform === "bluesky" && account?.status === "connected" && !JSON.stringify(accounts.json).includes("access_token_enc"), JSON.stringify(account));
    check("Connected account has the real Bluesky DID", typeof account?.external_id === "string" && account.external_id.startsWith("did:"), String(account?.external_id));

    const validate = await client.req("POST", `/api/social/accounts/${accountId}/validate`);
    check("Stored Bluesky session validates against the live API", validate.status === 200 && validate.json?.ok === true, `${validate.status} ${validate.text.slice(0, 200)}`);

    /* 3. Publish now through the normal API and worker path. */
    const caption = `PostBridge live check ${new Date().toISOString()} - real post from the publishing queue. #PostBridge`;
    const publish = await client.req("POST", "/api/posts", {
      title: "PostBridge live Bluesky check",
      baseCaption: caption,
      status: "publish",
      timezone: "UTC",
      mediaIds: [],
      destinations: [{ socialAccountId: accountId, caption }],
    });
    check("Publish request is accepted and queued as pending", publish.status === 201 && publish.json?.destinations?.[0]?.status === "pending", `${publish.status} ${publish.text.slice(0, 240)}`);
    if (publish.status !== 201) return;
    const postId = publish.json.postId as string;

    const dest = await pollDestination(client, postId);
    console.log(`Destination: status=${dest?.status ?? "missing"} externalPostId=${dest?.external_post_id ?? "none"} url=${dest?.external_url ?? "none"}`);
    if (dest?.error_message) console.log(`Platform error: ${dest.error_message}`);
    check(
      "Destination is published with a real Bluesky post ID",
      dest?.status === "published" && typeof dest?.external_post_id === "string" && /^at:\/\/did:[^/]+\/app\.bsky\.feed\.post\/[a-z0-9]+$/i.test(dest.external_post_id),
      JSON.stringify(dest)
    );
    check("Publish records a public bsky.app URL", typeof dest?.external_url === "string" && dest.external_url.startsWith("https://bsky.app/profile/") && dest.external_url.includes("/post/"), String(dest?.external_url));
    check("Failed publishes did not happen (external ID is present)", Boolean(dest?.external_post_id), JSON.stringify(dest));

    if (dest?.status !== "published" || !dest?.external_post_id) return;

    /* 4. Read the post back from Bluesky independently of PostBridge. */
    const live = await publicPostCheck(dest.external_post_id);
    check("Bluesky public API returns the created record", live.ok === true, live.detail);
    const record = live.data as any;
    check("Bluesky record URI matches the stored post ID", record?.uri === dest.external_post_id, `${record?.uri} vs ${dest.external_post_id}`);
    check("Bluesky record contains the exact caption text", record?.value?.text === caption, JSON.stringify(record?.value?.text));

    /* 5. Confirm the app shows it in the published list. */
    const published = await client.req("GET", "/api/posts?view=published");
    const listed = (published.json?.posts ?? []).find((p: any) => p.id === postId);
    check("Published view lists the confirmed destination", Boolean(listed?.destinations?.some((d: any) => d.status === "published" && d.external_url)), JSON.stringify(listed?.destinations?.map((d: any) => d.status)));

    console.log("\nREAL POST ID:", dest.external_post_id);
    console.log("REAL POST URL:", dest.external_url);
  } finally {
    if (loggedIn) {
      const cleanup = await client.req("DELETE", "/api/account", { password: testPassword, confirm: "DELETE" }).catch(() => null);
      const ok = cleanup?.status === 200;
      console.log(`${ok ? "PASS" : "WARN"}  Cleanup: throw-away PostBridge user deleted${ok ? "" : " (manual cleanup needed)"}`);
      if (!ok) results.push({ name: "Cleanup: throw-away PostBridge user deleted", ok: false, detail: cleanup ? `${cleanup.status} ${cleanup.text.slice(0, 160)}` : "network error" });
    }
  }
}

main()
  .catch((e) => {
    console.error(`\nLive check stopped: ${e?.message ?? e}`);
    process.exitCode = 1;
  })
  .finally(() => {
    const failed = results.filter((r) => !r.ok);
    console.log(`\n==== ${results.length - failed.length} / ${results.length} live checks passed ====`);
    if (failed.length) process.exitCode = 1;
  });
