import { NextRequest } from "next/server";
import { z } from "zod";
import { route, readJson, ok, requireApiAdmin, requestIp } from "@/lib/http";
import { getAllPlans, updatePlan } from "@/lib/entitlements";
import { DEFAULT_PLANS } from "@/lib/defaults";
import { logAudit } from "@/lib/audit";

const planSchema = z.object({
  key: z.enum(["free", "pro"]),
  name: z.string().trim().min(1).max(40),
  tagline: z.string().trim().max(160).optional().default(""),
  priceMonthly: z.number().min(0).max(10000),
  priceYearly: z.number().min(0).max(100000),
  maxWorkspaces: z.number().int().min(1).max(100),
  maxSocialAccounts: z.number().int().min(1).max(100),
  maxPublishesPerMonth: z.number().int().min(0).max(1000000),
  maxMediaPerPost: z.number().int().min(0).max(50),
  maxUploadMb: z.number().int().min(1).max(500),
  aiAssistant: z.boolean(),
  aiGenerationsPerMonth: z.number().int().min(0).max(1000000),
  videoClipper: z.boolean().optional(),
  clipsPerMonth: z.number().int().min(0).max(1000000).optional(),
  advancedScheduling: z.boolean(),
  advancedAnalytics: z.boolean(),
  prioritySupport: z.boolean(),
  features: z.array(z.string().trim().max(120)).max(20).optional(),
});

export const GET = route(async () => {
  await requireApiAdmin();
  return ok({ plans: await getAllPlans(), defaults: DEFAULT_PLANS });
});

/** Update plan entitlements. Stored in platform_settings; no code deploy needed. */
export const PUT = route(async (req: NextRequest) => {
  const admin = await requireApiAdmin();
  const input = await readJson(req, planSchema);
  const { key, ...rest } = input;
  const current = (await getAllPlans())[key];
  await updatePlan(
    key,
    { ...current, ...rest, tagline: rest.tagline ?? current.tagline, features: rest.features && rest.features.length ? rest.features : current.features },
    admin.user.id
  );
  await logAudit({ workspaceId: admin.workspace.id, userId: admin.user.id, action: "admin.plan_updated", entityType: "platform_setting", entityId: `plan_${input.key}`, metadata: { ...input }, ip: requestIp(req) });
  return ok({ ok: true, plans: await getAllPlans(), message: `${input.name} plan limits saved.` });
});
