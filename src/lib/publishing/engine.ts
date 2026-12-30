import { getCloudflareContext } from "@opennextjs/cloudflare";
import { all, get, run, nowIso, parseJson } from "../db";
import { decryptToken, encryptToken, newId, redactSensitive } from "../crypto";
import { getAdapter } from "../publishers/registry";
import { PlatformError, type ConnectedAccount, type MediaInput, type PostContent } from "../publishers/types";
import { isPlatformId, type PlatformId } from "../platforms";
import { readMediaFile } from "../media";
import type { PublisherAdapter } from "../publishers/types";

type SocialAccountRow = {
  id: string;
  workspace_id: string;
  platform: string;
  account_name: string;
  account_handle: string | null;
  external_id: string;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_expires_at: string | null;
  status: string;
  metadata: string;
};

/**
 * Runs a promise after the HTTP response. On Workers it is registered with ctx.waitUntil
 * (so it is not killed when the response finishes); on Node it simply runs in the background.
 */
export function runInBackground(promise: Promise<unknown>) {
  const task = promise.catch((e) => console.error("[worker] background run failed", e));
  try {
    const ctx = getCloudflareContext() as unknown as { ctx?: { waitUntil(p: Promise<unknown>): void } } | null;
    if (ctx?.ctx && typeof ctx.ctx.waitUntil === "function") {
      ctx.ctx.waitUntil(task);
      return;
    }
  } catch {
    /* plain Node: the promise keeps running in the background */
  }
}

export function toConnectedAccount(row: SocialAccountRow): ConnectedAccount {
  if (!isPlatformId(row.platform)) throw new PlatformError(`Unsupported platform: ${row.platform}`, { code: "unsupported_platform" });
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    platform: row.platform,
    accountName: row.account_name,
    accountHandle: row.account_handle,
    externalId: row.external_id,
    accessToken: row.access_token_enc ? decryptToken(row.access_token_enc) : null,
    refreshToken: row.refresh_token_enc ? decryptToken(row.refresh_token_enc) : null,
    tokenExpiresAt: row.token_expires_at,
    metadata: parseJson<Record<string, any>>(row.metadata, {}),
  };
}

export async function loadSocialAccount(accountId: string): Promise<SocialAccountRow | undefined> {
  return get<SocialAccountRow>(`SELECT * FROM social_accounts WHERE id = ?`, [accountId]);
}

async function notify(userId: string | null, workspaceId: string, type: string, title: string, body: string, link?: string) {
  if (!userId) return;
  await run(
    `INSERT INTO notifications (id, user_id, workspace_id, type, title, body, link) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [newId("ntf"), userId, workspaceId, type, title, body, link ?? null]
  );
}

/** Refreshes an expiring token when the adapter supports refresh. Returns an up-to-date ConnectedAccount. */
export async function ensureFreshToken(adapter: PublisherAdapter, account: ConnectedAccount): Promise<ConnectedAccount> {
  const expiresAt = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : null;
  const needsRefresh = expiresAt !== null && expiresAt - Date.now() < 5 * 60 * 1000;
  if (!needsRefresh || !account.refreshToken) return account;
  try {
    const refreshed = await adapter.refreshToken(account);
    if (!refreshed) return account;
    await run(
      `UPDATE social_accounts SET access_token_enc = ?, refresh_token_enc = ?, token_expires_at = ?, last_refreshed_at = ?, updated_at = ?
        WHERE id = ?`,
      [
        encryptToken(refreshed.accessToken),
        refreshed.refreshToken ? encryptToken(refreshed.refreshToken) : null,
        refreshed.expiresAt ?? null,
        nowIso(),
        nowIso(),
        account.id,
      ]
    );
    return {
      ...account,
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken ?? account.refreshToken,
      tokenExpiresAt: refreshed.expiresAt ?? null,
    };
  } catch (e: any) {
    await run(`UPDATE social_accounts SET status = 'needs_reauth', status_error = ?, updated_at = ? WHERE id = ?`, [
      redactSensitive(`Token refresh failed: ${e?.message ?? "unknown error"}`).slice(0, 500),
      nowIso(),
      account.id,
    ]);
    throw new PlatformError("The access token expired and could not be refreshed. Reconnect the account.", { code: "auth_error" });
  }
}

/* ------------------------------------------------------------------ */
/* Job helpers                                                         */
/* ------------------------------------------------------------------ */
export function jobIdempotencyKey(destinationId: string): string {
  return `job_${destinationId}`;
}

export async function upsertJobForDestination(params: {
  workspaceId: string;
  postId: string;
  destinationId: string;
  runAt: string;
  status: "scheduled" | "queued";
}) {
  const existing = await get<{ id: string; status: string }>(`SELECT id, status FROM publishing_jobs WHERE destination_id = ?`, [params.destinationId]);
  if (existing) {
    if (existing.status === "completed") return; // never re-run a completed destination
    await run(`UPDATE publishing_jobs SET status = ?, run_at = ?, updated_at = ?, last_error = NULL, completed_at = NULL WHERE id = ? AND status <> 'processing'`, [
      params.status,
      params.runAt,
      nowIso(),
      existing.id,
    ]);
    return;
  }
  await run(
    `INSERT INTO publishing_jobs (id, workspace_id, post_id, destination_id, status, run_at, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [newId("job"), params.workspaceId, params.postId, params.destinationId, params.status, params.runAt, jobIdempotencyKey(params.destinationId)]
  );
}

/* ------------------------------------------------------------------ */
/* Worker                                                              */
/* ------------------------------------------------------------------ */
type JobRow = {
  id: string;
  workspace_id: string;
  post_id: string;
  destination_id: string;
  status: string;
  run_at: string;
  attempts: number;
  max_attempts: number;
};

export type ProcessSummary = { processed: number; published: number; failed: number; retried: number; skipped: number };

function backoffMs(attempt: number): number {
  return Math.min(15 * 60 * 1000, 60_000 * Math.pow(2, Math.max(0, attempt - 1)));
}

function defaultWorkerId(): string {
  const pid = typeof process !== "undefined" && typeof process.pid === "number" ? `-${process.pid}` : "";
  return `worker${pid}-${newId("w")}`;
}

export async function processDueJobs(opts: { limit?: number; workerId?: string } = {}): Promise<ProcessSummary> {
  const workerId = opts.workerId ?? defaultWorkerId();
  const limit = opts.limit ?? 10;
  const summary: ProcessSummary = { processed: 0, published: 0, failed: 0, retried: 0, skipped: 0 };
  const now = nowIso();

  const due = await all<JobRow>(
    `SELECT id, workspace_id, post_id, destination_id, status, run_at, attempts, max_attempts
       FROM publishing_jobs
      WHERE status IN ('scheduled','queued') AND run_at <= ?
      ORDER BY run_at ASC LIMIT ?`,
    [now, limit]
  );

  for (const job of due) {
    // Atomic claim: only one worker can take a job.
    const claim = await run(
      `UPDATE publishing_jobs SET status = 'processing', locked_at = ?, locked_by = ?, attempts = attempts + 1, updated_at = ?
        WHERE id = ? AND status IN ('scheduled','queued')`,
      [nowIso(), workerId, nowIso(), job.id]
    );
    if (claim.changes !== 1) continue;
    summary.processed++;
    try {
      const result = await processJob(job, workerId);
      if (result === "published") summary.published++;
      else if (result === "failed") summary.failed++;
      else if (result === "retried") summary.retried++;
      else summary.skipped++;
    } catch (e) {
      console.error("[worker] job crashed", job.id, e);
      summary.failed++;
      await run(`UPDATE publishing_jobs SET status = 'failed', locked_at = NULL, locked_by = NULL, last_error = ?, updated_at = ? WHERE id = ?`, [
        String((e as any)?.message ?? e).slice(0, 1000),
        nowIso(),
        job.id,
      ]).catch(() => undefined);
    }
  }
  return summary;
}

type DestinationRow = {
  id: string;
  post_id: string;
  workspace_id: string;
  social_account_id: string | null;
  platform: string;
  caption: string;
  status: string;
  external_post_id: string | null;
  idempotency_key: string | null;
};

type PostRow = {
  id: string;
  workspace_id: string;
  author_id: string | null;
  title: string;
  base_caption: string;
  link_url: string | null;
  status: string;
  scheduled_for: string | null;
};

async function processJob(job: JobRow, workerId: string): Promise<"published" | "failed" | "retried" | "skipped"> {
  void workerId;
  const startedAt = nowIso();
  const destination = await get<DestinationRow>(`SELECT * FROM post_destinations WHERE id = ?`, [job.destination_id]);
  const post = await get<PostRow>(`SELECT * FROM posts WHERE id = ?`, [job.post_id]);

  const finishJob = async (status: "completed" | "failed" | "queued" | "cancelled", fields: { lastError?: string | null; runAt?: string; completed?: boolean } = {}) => {
    await run(
      `UPDATE publishing_jobs SET status = ?, locked_at = NULL, locked_by = NULL, last_error = ?, updated_at = ?, completed_at = ?, run_at = COALESCE(?, run_at) WHERE id = ?`,
      [status, fields.lastError ?? null, nowIso(), fields.completed ? nowIso() : null, fields.runAt ?? null, job.id]
    );
  };

  if (!destination || !post) {
    await finishJob("failed", { lastError: "Destination or post no longer exists." });
    return "failed";
  }

  // Duplicate prevention: a destination that already published is never processed again.
  if (destination.status === "published" || destination.external_post_id) {
    await finishJob("completed", { completed: true });
    return "skipped";
  }
  if (destination.status === "cancelled") {
    await finishJob("cancelled", { lastError: "Cancelled by the user." });
    return "skipped";
  }

  const attemptNumber = job.attempts; // already incremented at claim time
  const attemptId = newId("att");
  await run(
    `INSERT INTO publishing_attempts (id, job_id, workspace_id, destination_id, attempt_number, status, started_at)
     VALUES (?, ?, ?, ?, ?, 'started', ?)`,
    [attemptId, job.id, job.workspace_id, destination.id, attemptNumber, startedAt]
  );
  await run(`UPDATE post_destinations SET status = 'processing', updated_at = ? WHERE id = ?`, [nowIso(), destination.id]);
  await run(`UPDATE posts SET status = 'publishing', updated_at = ? WHERE id = ?`, [nowIso(), post.id]);

  const attemptFailed = async (rawMessage: string, retryable: boolean, code?: string): Promise<"failed" | "retried"> => {
    const message = redactSensitive(rawMessage);
    const finished = nowIso();
    const duration = new Date(finished).getTime() - new Date(startedAt).getTime();
    await run(
      `UPDATE publishing_attempts SET status = 'failed', error_message = ?, provider_response = ?, finished_at = ?, duration_ms = ? WHERE id = ?`,
      [message.slice(0, 1000), code ? JSON.stringify({ code }) : null, finished, duration, attemptId]
    );
    const canRetry = retryable && attemptNumber < job.max_attempts;
    if (canRetry) {
      const nextRun = new Date(Date.now() + backoffMs(attemptNumber)).toISOString();
      await run(`UPDATE post_destinations SET status = 'scheduled', error_message = ?, error_code = ?, updated_at = ? WHERE id = ?`, [
        message.slice(0, 1000),
        code ?? null,
        finished,
        destination.id,
      ]);
      await finishJob("queued", { lastError: message.slice(0, 1000), runAt: nextRun });
      await refreshPostStatus(post.id, post.workspace_id, post.author_id);
      return "retried";
    }
    await run(
      `UPDATE post_destinations SET status = 'failed', error_message = ?, error_code = ?, published_at = NULL, updated_at = ? WHERE id = ?`,
      [message.slice(0, 1000), code ?? null, finished, destination.id]
    );
    await finishJob("failed", { lastError: message.slice(0, 1000) });
    await notify(post.author_id, post.workspace_id, "publish_failed", "Publishing failed", message.slice(0, 300), "/dashboard/failed");
    await refreshPostStatus(post.id, post.workspace_id, post.author_id);
    return "failed";
  };

  if (!isPlatformId(destination.platform)) {
    return attemptFailed(`Unsupported platform: ${destination.platform}`, false, "unsupported_platform");
  }
  const platform = destination.platform as PlatformId;
  let adapter: PublisherAdapter;
  try {
    adapter = getAdapter(platform);
  } catch (e: any) {
    return attemptFailed(e?.message ?? "No adapter registered.", false, "unsupported_platform");
  }

  if (!destination.social_account_id) {
    return attemptFailed("The social account for this destination was disconnected. Edit the post and choose an account.", false, "account_missing");
  }
  const accountRow = await loadSocialAccount(destination.social_account_id);
  if (!accountRow || accountRow.workspace_id !== job.workspace_id) {
    return attemptFailed("The social account is no longer available in this workspace.", false, "account_missing");
  }
  if (accountRow.status === "disconnected") {
    return attemptFailed("The social account is disconnected. Reconnect it and try again.", false, "account_disconnected");
  }

  let account: ConnectedAccount;
  try {
    account = await ensureFreshToken(adapter, toConnectedAccount(accountRow));
  } catch (e: any) {
    return attemptFailed(e?.message ?? "Token refresh failed.", false, e?.code ?? "auth_error");
  }

  // Load media attached to the post (only media owned by the same workspace).
  const mediaRows = await all<{ id: string; mime_type: string; kind: "image" | "video"; file_name: string; size_bytes: number; storage_path: string }>(
    `SELECT id, mime_type, kind, file_name, size_bytes, storage_path FROM media_assets
      WHERE post_id = ? AND workspace_id = ? AND deleted_at IS NULL ORDER BY created_at ASC`,
    [post.id, post.workspace_id]
  );
  const media: (MediaInput & { mediaId: string })[] = [];
  for (const m of mediaRows) {
    const buffer = await readMediaFile(m.storage_path);
    if (!buffer) return attemptFailed(`Media file "${m.file_name}" is missing from storage. Re-upload it.`, false, "media_missing");
    media.push({ mediaId: m.id, fileName: m.file_name, mimeType: m.mime_type, kind: m.kind, buffer, sizeBytes: m.size_bytes });
  }

  const caption = destination.caption.trim() || post.base_caption;
  const content: PostContent = { caption, title: post.title, linkUrl: post.link_url, media };

  // Pre-flight content validation (fail fast, no retries for invalid content).
  const issues = adapter.validateContent(content).filter((i) => i.severity === "error");
  if (issues.length) return attemptFailed(issues.map((i) => i.message).join(" "), false, issues[0].code);

  // Record sanitized request summary (never tokens).
  await run(`UPDATE publishing_attempts SET provider_request = ? WHERE id = ?`, [
    JSON.stringify({
      platform,
      accountId: account.id,
      captionLength: caption.length,
      media: media.map((m) => ({ id: m.mediaId, kind: m.kind, mimeType: m.mimeType, bytes: m.sizeBytes })),
      link: post.link_url ?? null,
      idempotencyKey: destination.idempotency_key,
    }),
    attemptId,
  ]);

  try {
    const result = await adapter.publishPost(account, content);
    if (!result.externalPostId) {
      return attemptFailed("The platform did not confirm the post. It was not marked as published.", true, "not_confirmed");
    }
    // Ask the platform to confirm when it exposes a status endpoint.
    const status = await adapter.checkPublishingStatus(account, result.externalPostId).catch(() => ({ status: "published" as const }));
    if (status.status === "failed") {
      return attemptFailed(`The platform reported the post as failed after publishing: ${status.error ?? "unknown reason"}`, true, "provider_reported_failure");
    }
    const confirmedAt = nowIso();
    const duration = new Date(confirmedAt).getTime() - new Date(startedAt).getTime();
    const responseSummary = JSON.stringify({
      externalPostId: result.externalPostId,
      externalUrl: result.externalUrl ?? null,
      status: status.status,
      providerResponse: result.providerResponse ?? null,
    }).slice(0, 4000);

    await run(
      `UPDATE post_destinations SET status = 'published', published_at = ?, external_post_id = ?, external_url = ?, error_message = NULL, error_code = NULL,
              attempt_count = attempt_count + 1, updated_at = ? WHERE id = ? AND status <> 'published'`,
      [confirmedAt, result.externalPostId, result.externalUrl ?? null, confirmedAt, destination.id]
    );
    await run(
      `UPDATE publishing_attempts SET status = 'succeeded', provider_response = ?, finished_at = ?, duration_ms = ? WHERE id = ?`,
      [responseSummary, confirmedAt, duration, attemptId]
    );
    await run(
      `INSERT INTO usage_events (id, workspace_id, user_id, event_type, quantity, post_id, destination_id, metadata)
       VALUES (?, ?, ?, 'publish', 1, ?, ?, ?)`,
      [newId("use"), job.workspace_id, post.author_id, post.id, destination.id, JSON.stringify({ platform, accountId: account.id })]
    );
    await finishJob("completed", { completed: true });
    await notify(
      post.author_id,
      job.workspace_id,
      "publish_succeeded",
      `Published to ${accountRow.account_name}`,
      `"${post.title || caption.slice(0, 60) || "Post"}" is now live.`,
      result.externalUrl ?? "/dashboard/published"
    );
    await refreshPostStatus(post.id, post.workspace_id, post.author_id);
    return "published";
  } catch (e: any) {
    const isPlatform = e instanceof PlatformError;
    const retryable = isPlatform ? e.retryable : true; // unknown errors may be transient
    const code = isPlatform ? e.code : "unexpected_error";
    // Never treat timeouts or ambiguous network failures as success. Retry when allowed.
    return attemptFailed(e?.message ?? "Unknown publishing error.", retryable, code);
  }
}

/** Recomputes the parent post status from its destinations. */
export async function refreshPostStatus(postId: string, workspaceId: string, authorId: string | null) {
  void authorId;
  const dests = await all<{ status: string }>(`SELECT status FROM post_destinations WHERE post_id = ? AND workspace_id = ?`, [postId, workspaceId]);
  if (dests.length === 0) return;
  const statuses = dests.map((d) => d.status);
  const allTerminal = statuses.every((s) => ["published", "failed", "cancelled"].includes(s));
  let next: string;
  if (!allTerminal) {
    if (statuses.some((s) => s === "processing")) next = "publishing";
    else if (statuses.some((s) => s === "scheduled") && statuses.every((s) => s !== "draft" && s !== "pending")) next = "scheduled";
    else next = "draft";
  } else if (statuses.some((s) => s === "published")) {
    next = "published";
  } else if (statuses.some((s) => s === "failed")) {
    next = "failed";
  } else {
    next = "cancelled";
  }
  const publishedAt = next === "published" ? nowIso() : null;
  if (next === "published") {
    await run(`UPDATE posts SET status = ?, published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ? AND workspace_id = ?`, [next, publishedAt, nowIso(), postId, workspaceId]);
  } else {
    await run(`UPDATE posts SET status = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`, [next, nowIso(), postId, workspaceId]);
  }
}
