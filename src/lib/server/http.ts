import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "./env";
import { AppError } from "./errors";
import { endSession, requireUser, type User } from "./session";

/** Rejects cross-site writes: the Origin must be ours and the body must be JSON. */
export function checkSameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (origin !== new URL(env.appUrl).origin) {
    throw new AppError(`Request blocked: open the app at ${env.appUrl}.`, 403, "origin");
  }
}

export async function readBody<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    throw new AppError("Expected a JSON body.", 415);
  }
  // Counted as it arrives, so an oversized body is never held in memory whole.
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (req.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    // Room for the longest draft the routes accept, in any alphabet.
    if (size > 300_000) throw new AppError("Request is too large.", 413);
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AppError("Body is not valid JSON.");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new AppError(`Invalid request: ${z.prettifyError(parsed.error)}`, 422, "invalid");
  return parsed.data;
}

export function errorResponse(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  // Log the type only: provider errors can carry email content.
  console.error("Unhandled error:", error instanceof Error ? `${error.name}: ${error.message}` : typeof error);
  return NextResponse.json({ error: "Something went wrong. Try again.", code: "internal" }, { status: 500 });
}

type Ctx<P> = { params: Promise<P> };

export function route<P = Record<string, never>>(
  handler: (req: Request, user: User, params: P) => Promise<unknown>,
) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      checkSameOrigin(req);
      const user = await requireUser();
      const result = await handler(req, user, await ctx.params);
      return NextResponse.json(result ?? { ok: true }, { headers: { "cache-control": "no-store" } });
    } catch (error) {
      // Without this the app would reload into the same failure and never offer "Connect Gmail".
      if (error instanceof AppError && error.code === "reauth") await endSession();
      return errorResponse(error);
    }
  };
}

const hits = new Map<string, number[]>();

/** In-memory sliding window; enough for a single-process deployment. */
export function rateLimit(key: string, max: number, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new AppError("Too many requests. Wait a minute and try again.", 429, "rate_limit");
  recent.push(now);
  hits.set(key, recent);
}
