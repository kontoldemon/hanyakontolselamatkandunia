import { NextResponse } from "next/server";
import { adminApiConfig, adminApiConfigError } from "@/lib/adminApi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const configError = adminApiConfigError();
  if (configError) return configError;
  const { baseUrl, headers } = adminApiConfig();

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const wantsStream = body.stream === true;
    const upstreamPath = wantsStream ? "/llm/chat/stream" : "/llm/chat";
    const response = await fetch(new URL(upstreamPath, baseUrl), {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ prompt: body.prompt ?? "", context: body.context ?? "" }),
      signal: AbortSignal.timeout(45000),
    });

    if (!response.ok) {
      return NextResponse.json(
        { ok: false, error: `${response.status} ${response.statusText}` },
        { status: 200 },
      );
    }

    if (wantsStream && response.body) {
      return new Response(response.body, {
        status: 200,
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store, no-transform",
          "X-Accel-Buffering": "no",
        },
      });
    }

    return NextResponse.json(await response.json());
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "request failed" },
      { status: 200 },
    );
  }
}

