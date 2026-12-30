import { NextRequest, NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { getAuth, getClientIp, type AuthContext } from "./auth";

export type ApiError = { error: string; code?: string; details?: unknown };

export function ok<T>(data: T, init?: number | ResponseInit) {
  return NextResponse.json(data as any, typeof init === "number" ? { status: init } : init);
}

export function fail(message: string, status = 400, code?: string, details?: unknown) {
  return NextResponse.json<ApiError>({ error: message, code, details }, { status });
}

export class HttpError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status = 400, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** CSRF defence: for state-changing requests, the Origin header must match the host. */
export function assertSameOrigin(req: NextRequest) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients (server-to-server, cron) are not cookie-CSRF vectors
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError("Invalid request origin.", 403, "bad_origin");
  }
  const hosts = new Set<string>();
  const host = req.headers.get("host");
  if (host) hosts.add(host);
  for (const part of (req.headers.get("x-forwarded-host") ?? "").split(",")) {
    if (part.trim()) hosts.add(part.trim());
  }
  // Behind a reverse proxy the Origin is the public host, while Host / X-Forwarded-Host
  // can be the internal upstream. APP_URL is the configured public host.
  try {
    hosts.add(new URL(process.env.APP_URL ?? "").host);
  } catch {
    // APP_URL not set or invalid: ignore.
  }
  if (!hosts.has(originHost)) {
    throw new HttpError("Cross-site request blocked.", 403, "bad_origin");
  }
}

export async function readJson<S extends ZodTypeAny>(req: NextRequest, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError("Request body must be valid JSON.", 400, "invalid_json");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new HttpError(first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input.", 422, "validation_error", parsed.error.flatten());
  }
  return parsed.data;
}

export async function requireApiAuth(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) throw new HttpError("You must be signed in.", 401, "unauthorized");
  return auth;
}

export async function requireApiAdmin(): Promise<AuthContext> {
  const auth = await requireApiAuth();
  if (auth.profile.role !== "admin") throw new HttpError("Administrator access required.", 403, "forbidden");
  return auth;
}

export function requestIp(req: NextRequest): string {
  return getClientIp(req.headers);
}

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Wraps a route handler with CSRF check and uniform error responses. */
export function route(handler: Handler): Handler {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        return fail(err.message, err.status, err.code, err.details);
      }
      if (err instanceof ZodError) {
        return fail(err.issues[0]?.message ?? "Invalid input.", 422, "validation_error");
      }
      // Platform (social network) errors are safe, user-facing messages.
      if (err && typeof err === "object" && (err as any).name === "PlatformError") {
        const pe = err as { message?: string; code?: string };
        return fail(pe.message ?? "The platform rejected the request.", 422, pe.code ?? "platform_error");
      }
      console.error(`[api] ${req.method} ${req.nextUrl.pathname} failed:`, err);
      return fail("Something went wrong on our side. Please try again.", 500, "internal_error");
    }
  };
}
