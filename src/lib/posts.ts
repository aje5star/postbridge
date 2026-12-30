import { all, get, run, nowIso, parseJson } from "./db";
import { newId } from "./crypto";
import { HttpError } from "./http";
import type { AuthContext } from "./auth";
import type { PostInput } from "./validation";
import { PLATFORMS, isPlatformId } from "./platforms";
import { getPlan, getWorkspaceUsage } from "./entitlements";
import { validateContentForPlatform } from "./validation";
import { refreshPostStatus, upsertJobForDestination, processDueJobs, runInBackground } from "./publishing/engine";
import { logAudit } from "./audit";

export type SocialAccountLite = {
  id: string;
  workspace_id: string;
  platform: string;
  account_name: string;
  account_handle: string | null;
  status: string;
  token_expires_at: string | null;
};

export type DestinationRecord = {
  id: string;
  post_id: string;
  workspace_id: string;
  social_account_id: string | null;
  platform: string;
  caption: string;
  status: string;
  scheduled_for: string | null;
  published_at: string | null;
  external_post_id: string | null;
  external_url: string | null;
  error_message: string | null;
  error_code: string | null;
  attempt_count: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
};

/** Runs the publishing queue after the HTTP response (ctx.waitUntil on Workers, background promise on Node). */
function kickWorker() {
  runInBackground(processDueJobs({ limit: 5 }));
}

export async function activePublishingLoad(workspaceId: string): Promise<number> {
  const row = await get<{ c: number }>(
    `SELECT COUNT(*) AS c FROM post_destinations WHERE workspace_id = ? AND status IN ('pending','scheduled','processing')`,
    [workspaceId]
  );
  return Number(row?.c ?? 0);
}

export async function savePost(auth: AuthContext, input: PostInput, postId?: string) {
  const workspaceId = auth.workspace.id;
  const action = input.status;
  const scheduledFor = input.scheduledFor ? new Date(input.scheduledFor) : null;

  if (action === "schedule") {
    if (!scheduledFor || Number.isNaN(scheduledFor.getTime())) throw new HttpError("Choose a valid date and time to schedule this post.", 422, "invalid_schedule");
    if (scheduledFor.getTime() < Date.now() + 30_000) throw new HttpError("The scheduled time must be in the future.", 422, "schedule_in_past");
  }
  if (!input.baseCaption.trim() && input.mediaIds.length === 0 && !input.title.trim() && action !== "draft") {
    throw new HttpError("Write some text or attach media before scheduling or publishing.", 422, "empty_post");
  }

  // Load existing post (must belong to this workspace).
  let existing: { id: string; status: string; author_id: string | null } | undefined;
  if (postId) {
    existing = await get(`SELECT id, status, author_id FROM posts WHERE id = ? AND workspace_id = ?`, [postId, workspaceId]);
    if (!existing) throw new HttpError("Post not found.", 404, "not_found");
    if (["processing"].includes(existing.status) && action !== "draft") {
      throw new HttpError("This post is being published right now. Try again in a moment.", 409, "post_processing");
    }
  }

  // Validate destination accounts (tenant-scoped).
  const destInputs = input.destinations.filter((d, i, arr) => arr.findIndex((x) => x.socialAccountId === d.socialAccountId) === i);
  const accounts = new Map<string, SocialAccountLite>();
  for (const d of destInputs) {
    const acc = await get<SocialAccountLite>(
      `SELECT id, workspace_id, platform, account_name, account_handle, status, token_expires_at FROM social_accounts WHERE id = ? AND workspace_id = ?`,
      [d.socialAccountId, workspaceId]
    );
    if (!acc) throw new HttpError("One of the selected social accounts was not found in this workspace.", 404, "account_not_found");
    if (acc.status === "disconnected") throw new HttpError(`${acc.account_name} is disconnected. Reconnect it or remove it from this post.`, 409, "account_disconnected");
    accounts.set(acc.id, acc);
  }
  if ((action === "schedule" || action === "publish") && destInputs.length === 0) {
    throw new HttpError("Select at least one social account destination.", 422, "no_destinations");
  }

  // Validate media ownership.
  const mediaRows = input.mediaIds.length
    ? await all<{ id: string; file_name: string; mime_type: string; kind: "image" | "video"; size_bytes: number }>(
        `SELECT id, file_name, mime_type, kind, size_bytes FROM media_assets
          WHERE workspace_id = ? AND deleted_at IS NULL AND id IN (${input.mediaIds.map(() => "?").join(",")})`,
        [workspaceId, ...input.mediaIds]
      )
    : [];
  if (mediaRows.length !== input.mediaIds.length) throw new HttpError("One or more media files were not found in your library.", 404, "media_not_found");
  const usage = await getWorkspaceUsage(workspaceId);
  if (mediaRows.length > usage.plan.maxMediaPerPost) {
    throw new HttpError(`Your plan allows up to ${usage.plan.maxMediaPerPost} media files per post.`, 402, "plan_limit");
  }

  // Per-destination content validation.
  const validationErrors: string[] = [];
  for (const d of destInputs) {
    const acc = accounts.get(d.socialAccountId)!;
    if (!isPlatformId(acc.platform)) continue;
    const caption = (d.caption ?? "").trim() || input.baseCaption;
    const issues = validateContentForPlatform(acc.platform, {
      caption,
      title: input.title,
      linkUrl: input.linkUrl,
      media: mediaRows.map((m) => ({ fileName: m.file_name, mimeType: m.mime_type, kind: m.kind, sizeBytes: m.size_bytes, buffer: Buffer.alloc(0) })),
    }).filter((i) => i.severity === "error");
    for (const issue of issues) validationErrors.push(issue.message);
  }
  if ((action === "schedule" || action === "publish") && validationErrors.length > 0) {
    throw new HttpError(validationErrors[0], 422, "content_invalid", validationErrors);
  }

  // Plan quota: each destination that will be published counts as one publishing action this month.
  if (action === "schedule" || action === "publish") {
    const plan = await getPlan(usage.planKey);
    const alreadyCounted = existing
      ? (
          await all<{ id: string }>(
            `SELECT id FROM post_destinations WHERE post_id = ? AND status IN ('pending','scheduled','processing')`,
            [existing.id]
          )
        ).map((r) => r.id)
      : [];
    const newCount = destInputs.length;
    const projected = usage.publishes.used + (await activePublishingLoad(workspaceId)) - alreadyCounted.length + newCount;
    if (projected > plan.maxPublishesPerMonth) {
      throw new HttpError(
        `This action would use ${projected} publishing actions this month, but the ${plan.name} plan allows ${plan.maxPublishesPerMonth}. Upgrade to Pro or schedule fewer destinations.`,
        402,
        "plan_limit"
      );
    }
  }

  const now = nowIso();
  const runsNow = action === "publish";

  let finalPostId = postId;
  if (!finalPostId) {
    finalPostId = newId("post");
    await run(
      `INSERT INTO posts (id, workspace_id, author_id, title, base_caption, link_url, status, scheduled_for, timezone)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
      [finalPostId, workspaceId, auth.user.id, input.title, input.baseCaption, input.linkUrl, scheduledFor && action === "schedule" ? scheduledFor.toISOString() : null, input.timezone || "UTC"]
    );
  } else {
    await run(
      `UPDATE posts SET title = ?, base_caption = ?, link_url = ?, scheduled_for = ?, timezone = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
      [input.title, input.baseCaption, input.linkUrl, scheduledFor && action === "schedule" ? scheduledFor.toISOString() : null, input.timezone || "UTC", now, finalPostId, workspaceId]
    );
  }

  // Sync media attachments: detach media no longer selected, attach selected.
  await run(`UPDATE media_assets SET post_id = NULL WHERE post_id = ? AND workspace_id = ?`, [finalPostId, workspaceId]);
  for (const m of mediaRows) {
    await run(`UPDATE media_assets SET post_id = ? WHERE id = ? AND workspace_id = ?`, [finalPostId, m.id, workspaceId]);
  }

  // Sync destinations.
  const existingDests = await all<DestinationRecord>(`SELECT * FROM post_destinations WHERE post_id = ? AND workspace_id = ?`, [finalPostId, workspaceId]);
  const keepAccountIds = new Set(destInputs.map((d) => d.socialAccountId));
  for (const old of existingDests) {
    const stillSelected = old.social_account_id && keepAccountIds.has(old.social_account_id);
    if (!stillSelected) {
      // Remove destination if it was never published; otherwise cancel remaining jobs and hide it by marking cancelled.
      await run(`UPDATE publishing_jobs SET status = 'cancelled', updated_at = ? WHERE destination_id = ? AND status IN ('scheduled','queued')`, [now, old.id]);
      if (old.status === "published") {
        await run(`UPDATE post_destinations SET social_account_id = NULL, updated_at = ? WHERE id = ?`, [now, old.id]);
      } else {
        await run(`DELETE FROM post_destinations WHERE id = ? AND workspace_id = ?`, [old.id, workspaceId]);
      }
    }
  }

  const savedDestinations: DestinationRecord[] = [];
  for (const d of destInputs) {
    const acc = accounts.get(d.socialAccountId)!;
    const old = existingDests.find((x) => x.social_account_id === d.socialAccountId);
    const caption = d.caption !== undefined && d.caption !== null ? d.caption : input.baseCaption;
    const status = action === "draft" ? "draft" : action === "schedule" ? "scheduled" : "pending";
    const destScheduledFor = action === "schedule" && scheduledFor ? scheduledFor.toISOString() : null;

    let destId: string;
    if (old) {
      destId = old.id;
      if (old.status === "published") {
        // Already published destinations are immutable history: update the stored caption only.
        await run(`UPDATE post_destinations SET caption = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`, [caption, now, old.id, workspaceId]);
        savedDestinations.push({ ...old, caption });
        continue;
      }
      await run(
        `UPDATE post_destinations SET caption = ?, status = ?, scheduled_for = ?, error_message = NULL, error_code = NULL, updated_at = ? WHERE id = ? AND workspace_id = ?`,
        [caption, status, destScheduledFor, now, old.id, workspaceId]
      );
      await run(`UPDATE publishing_jobs SET status = 'cancelled', updated_at = ? WHERE destination_id = ? AND status IN ('scheduled','queued')`, [now, old.id]);
      destId = old.id;
    } else {
      destId = newId("dst");
      await run(
        `INSERT INTO post_destinations (id, post_id, workspace_id, social_account_id, platform, caption, status, scheduled_for, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [destId, finalPostId, workspaceId, acc.id, acc.platform, caption, status, destScheduledFor, `idem_${destId}`]
      );
    }

    if (action === "schedule") {
      await upsertJobForDestination({
        workspaceId,
        postId: finalPostId,
        destinationId: destId,
        runAt: destScheduledFor!,
        status: "scheduled",
      });
    } else if (action === "publish") {
      await run(`UPDATE post_destinations SET status = 'pending', updated_at = ? WHERE id = ?`, [now, destId]);
      await upsertJobForDestination({ workspaceId, postId: finalPostId, destinationId: destId, runAt: nowIso(), status: "queued" });
    }
    savedDestinations.push((await get<DestinationRecord>(`SELECT * FROM post_destinations WHERE id = ?`, [destId]))!);
  }

  if (action === "draft") {
    await run(`UPDATE posts SET status = 'draft', scheduled_for = NULL, updated_at = ? WHERE id = ? AND workspace_id = ?`, [now, finalPostId, workspaceId]);
  } else {
    await refreshPostStatus(finalPostId, workspaceId, auth.user.id);
  }
  const result = { postId: finalPostId, destinations: savedDestinations };

  await logAudit({
    workspaceId,
    userId: auth.user.id,
    action: action === "draft" ? "post.saved_draft" : action === "schedule" ? "post.scheduled" : "post.publish_requested",
    entityType: "post",
    entityId: result.postId,
    metadata: { destinations: result.destinations.map((d) => ({ id: d.id, platform: d.platform, status: d.status })) },
  });

  if (runsNow) kickWorker();
  return result;
}

export async function deletePost(auth: AuthContext, postId: string) {
  const post = await get<{ id: string; status: string }>(`SELECT id, status FROM posts WHERE id = ? AND workspace_id = ?`, [postId, auth.workspace.id]);
  if (!post) throw new HttpError("Post not found.", 404, "not_found");
  if (post.status === "publishing") throw new HttpError("This post is publishing right now and cannot be deleted.", 409, "post_processing");
  await run(
    `UPDATE publishing_jobs SET status = 'cancelled', updated_at = ? WHERE post_id = ? AND workspace_id = ? AND status IN ('scheduled','queued')`,
    [nowIso(), postId, auth.workspace.id]
  );
  // Published history: keep the post but cancel jobs; unpublishable drafts are removed completely.
  const publishedCount = Number(
    (await get<{ c: number }>(`SELECT COUNT(*) AS c FROM post_destinations WHERE post_id = ? AND status = 'published'`, [postId]))?.c ?? 0
  );
  if (publishedCount > 0) {
    await run(`UPDATE posts SET status = 'cancelled', scheduled_for = NULL, updated_at = ? WHERE id = ?`, [nowIso(), postId]);
    await run(`UPDATE post_destinations SET status = 'cancelled', updated_at = ? WHERE post_id = ? AND status IN ('draft','scheduled','pending','failed')`, [nowIso(), postId]);
    await run(`UPDATE media_assets SET post_id = NULL WHERE post_id = ?`, [postId]);
  } else {
    await run(`DELETE FROM posts WHERE id = ? AND workspace_id = ?`, [postId, auth.workspace.id]);
    await run(`UPDATE media_assets SET post_id = NULL WHERE post_id = ?`, [postId]);
  }
  await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "post.deleted", entityType: "post", entityId: postId });
}

export async function retryDestination(auth: AuthContext, destinationId: string) {
  const dest = await get<DestinationRecord>(`SELECT * FROM post_destinations WHERE id = ? AND workspace_id = ?`, [destinationId, auth.workspace.id]);
  if (!dest) throw new HttpError("Destination not found.", 404, "not_found");
  if (!["failed", "cancelled", "scheduled"].includes(dest.status)) throw new HttpError("Only failed or cancelled destinations can be retried.", 409, "invalid_state");
  const post = await get<{ id: string; author_id: string | null }>(`SELECT id, author_id FROM posts WHERE id = ?`, [dest.post_id]);
  const now = nowIso();
  await run(`UPDATE post_destinations SET status = 'pending', error_message = NULL, error_code = NULL, updated_at = ? WHERE id = ?`, [now, dest.id]);
  await run(
    `INSERT INTO publishing_jobs (id, workspace_id, post_id, destination_id, status, run_at, idempotency_key)
     VALUES (?, ?, ?, ?, 'queued', ?, ?)
     ON CONFLICT(destination_id) DO UPDATE SET status = 'queued', run_at = excluded.run_at, attempts = 0, last_error = NULL, completed_at = NULL, updated_at = ?`,
    [newId("job"), auth.workspace.id, dest.post_id, dest.id, now, `job_${dest.id}`, now]
  );
  await run(`UPDATE posts SET status = 'publishing', updated_at = ? WHERE id = ?`, [now, dest.post_id]);
  await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "publish.retry_requested", entityType: "post_destination", entityId: dest.id });
  kickWorker();
  void post;
  return { ok: true };
}

export async function cancelPostSchedule(auth: AuthContext, postId: string) {
  const post = await get<{ id: string }>(`SELECT id FROM posts WHERE id = ? AND workspace_id = ?`, [postId, auth.workspace.id]);
  if (!post) throw new HttpError("Post not found.", 404, "not_found");
  const now = nowIso();
  await run(`UPDATE publishing_jobs SET status = 'cancelled', updated_at = ? WHERE post_id = ? AND workspace_id = ? AND status IN ('scheduled','queued')`, [now, postId, auth.workspace.id]);
  await run(
    `UPDATE post_destinations SET status = 'draft', scheduled_for = NULL, updated_at = ? WHERE post_id = ? AND workspace_id = ? AND status IN ('scheduled','pending','failed')`,
    [now, postId, auth.workspace.id]
  );
  await run(`UPDATE posts SET status = 'draft', scheduled_for = NULL, updated_at = ? WHERE id = ? AND workspace_id = ?`, [now, postId, auth.workspace.id]);
  await logAudit({ workspaceId: auth.workspace.id, userId: auth.user.id, action: "post.schedule_cancelled", entityType: "post", entityId: postId });
}

export type PostListItem = {
  id: string;
  title: string;
  base_caption: string;
  link_url: string | null;
  status: string;
  scheduled_for: string | null;
  timezone: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  author_id: string | null;
  destinations: {
    id: string;
    platform: string;
    status: string;
    caption: string;
    scheduled_for: string | null;
    published_at: string | null;
    external_url: string | null;
    error_message: string | null;
    error_code: string | null;
    attempt_count: number;
    social_account_id: string | null;
    account_name: string | null;
    account_handle: string | null;
  }[];
  media: { id: string; file_name: string; mime_type: string; kind: string; size_bytes: number }[];
};

export async function listPosts(workspaceId: string, opts: { statuses?: string[]; limit?: number; destinationStatus?: string; search?: string } = {}): Promise<PostListItem[]> {
  const limit = Math.min(opts.limit ?? 100, 200);
  const params: unknown[] = [workspaceId];
  let where = `p.workspace_id = ?`;
  if (opts.statuses?.length) {
    where += ` AND p.status IN (${opts.statuses.map(() => "?").join(",")})`;
    params.push(...opts.statuses);
  }
  if (opts.destinationStatus) {
    where += ` AND EXISTS (SELECT 1 FROM post_destinations d2 WHERE d2.post_id = p.id AND d2.status = ?)`;
    params.push(opts.destinationStatus);
  }
  if (opts.search) {
    where += ` AND (p.title LIKE ? OR p.base_caption LIKE ?)`;
    params.push(`%${opts.search}%`, `%${opts.search}%`);
  }
  const posts = await all<any>(
    `SELECT p.*, (SELECT COUNT(*) FROM post_destinations d WHERE d.post_id = p.id) AS dest_count
       FROM posts p WHERE ${where}
      ORDER BY COALESCE(p.scheduled_for, p.published_at, p.updated_at) DESC LIMIT ?`,
    [...params, limit]
  );
  return Promise.all(posts.map((p) => hydratePost(p)));
}

export async function getPostDetail(workspaceId: string, postId: string): Promise<PostListItem | null> {
  const p = await get<any>(`SELECT * FROM posts WHERE id = ? AND workspace_id = ?`, [postId, workspaceId]);
  if (!p) return null;
  return hydratePost(p);
}

async function hydratePost(p: any): Promise<PostListItem> {
  const [destinations, media] = await Promise.all([
    all<any>(
      `SELECT d.id, d.platform, d.status, d.caption, d.scheduled_for, d.published_at, d.external_url, d.error_message, d.error_code,
              d.attempt_count, d.social_account_id, s.account_name, s.account_handle
         FROM post_destinations d LEFT JOIN social_accounts s ON s.id = d.social_account_id
        WHERE d.post_id = ? ORDER BY d.created_at ASC`,
      [p.id]
    ),
    all<{ id: string; file_name: string; mime_type: string; kind: string; size_bytes: number }>(
      `SELECT id, file_name, mime_type, kind, size_bytes FROM media_assets WHERE post_id = ? AND deleted_at IS NULL ORDER BY created_at ASC`,
      [p.id]
    ),
  ]);
  return {
    id: p.id,
    title: p.title,
    base_caption: p.base_caption,
    link_url: p.link_url,
    status: p.status,
    scheduled_for: p.scheduled_for,
    timezone: p.timezone,
    published_at: p.published_at,
    created_at: p.created_at,
    updated_at: p.updated_at,
    author_id: p.author_id,
    destinations,
    media,
  };
}

export function platformName(platform: string): string {
  return isPlatformId(platform) ? PLATFORMS[platform].name : platform;
}

export type ActivityItem = {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: string;
  created_at: string;
  user_email: string | null;
};

export async function recentActivity(workspaceId: string, limit = 12): Promise<ActivityItem[]> {
  return all<ActivityItem>(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at, u.email AS user_email
       FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.workspace_id = ? ORDER BY a.created_at DESC LIMIT ?`,
    [workspaceId, limit]
  );
}

export function parseMeta(value: string | null | undefined): Record<string, any> {
  return parseJson<Record<string, any>>(value, {});
}
