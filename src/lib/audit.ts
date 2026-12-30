import { run } from "./db";
import { newId } from "./crypto";

export async function logAudit(entry: {
  workspaceId?: string | null;
  userId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}) {
  try {
    await run(
      `INSERT INTO audit_logs (id, workspace_id, user_id, action, entity_type, entity_id, metadata, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId("aud"),
        entry.workspaceId ?? null,
        entry.userId ?? null,
        entry.action,
        entry.entityType ?? null,
        entry.entityId ?? null,
        JSON.stringify(entry.metadata ?? {}),
        entry.ip ?? null,
      ]
    );
  } catch (e) {
    console.error("[audit] failed to write audit log", e);
  }
}
