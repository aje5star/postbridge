import { NextRequest } from "next/server";
import { z } from "zod";
import { route, readJson, ok, HttpError, requireApiAuth } from "@/lib/http";
import { getWorkspaceUsage } from "@/lib/entitlements";
import { run } from "@/lib/db";
import { newId } from "@/lib/crypto";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

const schema = z.object({
  prompt: z.string().trim().min(3, "Describe what the post should be about.").max(2000),
  tone: z.enum(["professional", "friendly", "bold", "casual", "inspirational"]).optional().default("friendly"),
  platform: z.string().max(30).optional().default("general"),
  includeHashtags: z.boolean().optional().default(true),
});

/** AI-assisted caption drafting. Requires an OpenAI-compatible API key and a Pro plan. */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireApiAuth();
  const limit = rateLimit(`ai:${auth.user.id}`, 20, 10 * 60 * 1000);
  if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

  const input = await readJson(req, schema);
  const usage = await getWorkspaceUsage(auth.workspace.id);
  if (!usage.plan.aiAssistant) {
    throw new HttpError("The AI assistant is available on the Pro plan. Upgrade in Billing to use it.", 402, "plan_limit");
  }
  if (usage.aiGenerations.used >= usage.aiGenerations.limit) {
    throw new HttpError(`You have used all ${usage.aiGenerations.limit} AI generations for this month.`, 402, "plan_limit");
  }
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    throw new HttpError("The AI provider is not configured on this server yet. Add AI_API_KEY (and optionally AI_BASE_URL, AI_MODEL) to enable it.", 503, "ai_not_configured");
  }
  const baseUrl = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.AI_MODEL || "gpt-4o-mini";

  const system = [
    "You write concise, engaging social media posts for PostBridge.",
    `Tone: ${input.tone}.`,
    input.platform !== "general" ? `Target platform: ${input.platform}. Respect its typical length and style.` : "",
    input.includeHashtags ? "End with 3-5 relevant hashtags." : "Do not include hashtags.",
    "Return only the post text, without explanations or quotes.",
  ]
    .filter(Boolean)
    .join(" ");

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: input.prompt },
        ],
        temperature: 0.7,
        max_tokens: 400,
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new HttpError("The AI provider could not be reached. Try again in a moment.", 502, "ai_unreachable");
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error("[ai] provider error", res.status, body.slice(0, 300));
    throw new HttpError(`The AI provider returned an error (${res.status}). Check the server's AI configuration.`, 502, "ai_provider_error");
  }
  const data = await res.json().catch(() => null);
  const text = String(data?.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new HttpError("The AI provider returned an empty response.", 502, "ai_empty");

  await run(`INSERT INTO usage_events (id, workspace_id, user_id, event_type, quantity, metadata) VALUES (?, ?, ?, 'ai_generate', 1, ?)`, [
    newId("use"),
    auth.workspace.id,
    auth.user.id,
    JSON.stringify({ model, platform: input.platform }),
  ]);
  return ok({ ok: true, text, usage: { used: usage.aiGenerations.used + 1, limit: usage.aiGenerations.limit } });
});
