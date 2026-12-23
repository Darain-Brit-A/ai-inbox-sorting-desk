import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { exchangeCode, storeTokens } from "@/lib/google/oauth";
import { db } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { AppError } from "@/lib/server/errors";
import { createSession } from "@/lib/server/session";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const [state, verifier] = ((await cookies()).get("desk_oauth")?.value ?? "").split(".");
  const fail = (code: string) => {
    const res = NextResponse.redirect(`${env.appUrl}/?error=${code}`);
    res.cookies.delete({ name: "desk_oauth", path: "/api/auth/google" });
    return res;
  };
  if (params.get("error")) return fail("denied");
  const code = params.get("code");
  if (!code || !state || !verifier || params.get("state") !== state) return fail("state");

  try {
    const { email, sub, tokens } = await exchangeCode(code, verifier);
    const userId = `google-${sub}`;
    db()
      .prepare(
        "INSERT INTO users (id, email, kind, created_at) VALUES (?, ?, 'google', ?) ON CONFLICT (id) DO UPDATE SET email = excluded.email",
      )
      .run(userId, email, Date.now());
    storeTokens(userId, tokens);
    const res = NextResponse.redirect(`${env.appUrl}/`);
    const session = createSession(userId);
    res.cookies.set(session.name, session.value, session.options);
    res.cookies.delete({ name: "desk_oauth", path: "/api/auth/google" });
    return res;
  } catch (error) {
    console.error("OAuth callback failed:", error instanceof Error ? error.message : "unknown");
    return fail(error instanceof AppError && error.code === "scope" ? "scope" : "oauth");
  }
}
