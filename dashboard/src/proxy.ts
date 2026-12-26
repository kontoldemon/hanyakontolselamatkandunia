import { NextRequest, NextResponse } from "next/server";
import { sessionCookieName, verifySessionToken } from "@/lib/auth";
import { isWebSessionRevoked } from "@/lib/webSessions";

const publicPaths = [
  "/",
  "/signin",
  "/privacy",
  "/api/auth/login",
  "/api/auth/verify",
  "/api/auth/logout",
  "/404",
  "/505",
  "/offline",
  "/favicon.ico",
  "/logo.svg",
  "/logo-grey.svg",
  "/cowrie-logo.png",
  "/world-atlas.json",
  "/sw.js",
];

function securityHeaders(response: NextResponse) {
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
  const evalDirective = process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'";
  response.headers.set(
    "Content-Security-Policy",
    `default-src 'self'; script-src 'self' 'unsafe-inline'${evalDirective} https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https: wss:; frame-src https://challenges.cloudflare.com; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
  );
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");
  response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  return response;
}

function isPublicPath(pathname: string) {
  return (
    publicPaths.includes(pathname) ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/api/auth/") ||
    /\.(png|jpg|jpeg|gif|svg|ico|webp|json|woff2?|ttf|eot)$/i.test(pathname)
  );
}

function clearSessionCookie(response: NextResponse) {
  response.cookies.set({
    name: sessionCookieName(),
    value: "",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/signin") {
    const session = await verifySessionToken(request.cookies.get(sessionCookieName())?.value);
    if (session) {
      if (await isWebSessionRevoked(session.sid)) {
        return securityHeaders(clearSessionCookie(NextResponse.next()));
      }
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      url.search = "";
      return securityHeaders(NextResponse.redirect(url));
    }
    return securityHeaders(NextResponse.next());
  }

  if (isPublicPath(pathname)) {
    return securityHeaders(NextResponse.next());
  }

  const session = await verifySessionToken(request.cookies.get(sessionCookieName())?.value);
  if (session) {
    if (await isWebSessionRevoked(session.sid)) {
      if (pathname.startsWith("/api/")) {
        return securityHeaders(clearSessionCookie(NextResponse.json({ ok: false, error: "session revoked" }, { status: 401 })));
      }
      const url = request.nextUrl.clone();
      url.pathname = "/signin";
      url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
      return securityHeaders(clearSessionCookie(NextResponse.redirect(url)));
    }
    return securityHeaders(NextResponse.next());
  }

  if (pathname.startsWith("/api/")) {
    return securityHeaders(NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 }));
  }

  const url = request.nextUrl.clone();
  url.pathname = "/signin";
  url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
  return securityHeaders(NextResponse.redirect(url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
