import { NextRequest, NextResponse } from "next/server";

/**
 * Lightweight edge guard: sends visitors without a session cookie to /login
 * before the dashboard renders. Full authorization (session lookup, role
 * checks, workspace scoping) happens server-side in the page layouts and APIs.
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = Boolean(req.cookies.get("pb_session")?.value);
  if (!hasSession && (pathname.startsWith("/dashboard") || pathname.startsWith("/admin"))) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*"],
};
