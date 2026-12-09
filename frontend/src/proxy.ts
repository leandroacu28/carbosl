import { NextResponse, type NextRequest } from "next/server";

import { AUTH_COOKIE } from "@/lib/app-config";

/**
 * Optimistic check only: it looks for the cookie without validating it. The
 * protected layout performs the real validation against the API.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    // Rewrites do not add X-Forwarded-For by themselves. Passing the headers
    // seen here relays the client address that Next.js fills in, which the API
    // needs to rate-limit per client.
    return NextResponse.next({ request: { headers: request.headers } });
  }
  if (request.cookies.has(AUTH_COOKIE)) {
    return NextResponse.next();
  }
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/configuraciones/:path*",
    "/catalogo/:path*",
    "/api/auth/login",
    "/api/setup/init",
  ],
};
