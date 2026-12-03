import { NextRequest, NextResponse } from "next/server";
import { sessionCookieName, verifySessionToken } from "@/lib/auth";
import { listWebSessions, revokeOtherWebSessions, revokeWebSession } from "@/lib/webSessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await verifySessionToken(request.cookies.get(sessionCookieName())?.value);
  if (!session) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const result = await listWebSessions();
  const sessions = result.sessions.map((item) => ({
    ...item,
    current: Boolean(session.sid && item.sid === session.sid),
  }));
  return NextResponse.json({
    ok: result.ok,
    currentSid: session.sid ?? null,
    sessions,
    ...(result.error ? { error: result.error } : {}),
  });
}

export async function DELETE(request: NextRequest) {
  const session = await verifySessionToken(request.cookies.get(sessionCookieName())?.value);
  if (!session) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode");
  const sid = searchParams.get("sid")?.trim() ?? "";

  if (mode === "others") {
    const result = await revokeOtherWebSessions(session.sid ?? "");
    return NextResponse.json({ ok: result.ok, revokedCount: result.revoked_count ?? 0 });
  }

  if (!sid) {
    return NextResponse.json({ ok: false, error: "sid is required" }, { status: 400 });
  }

  const ok = await revokeWebSession(sid);
  const response = NextResponse.json({ ok, revoked: sid });
  if (ok && session.sid && sid === session.sid) {
    response.cookies.set({
      name: sessionCookieName(),
      value: "",
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
  return response;
}
