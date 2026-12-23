import { NextResponse } from "next/server";
import { buildAuthUrl } from "@/lib/google/oauth";
import { env } from "@/lib/server/env";

export async function GET() {
  if (!env.googleConfigured) return NextResponse.redirect(`${env.appUrl}/?error=not_configured`);
  const { url, state, verifier } = buildAuthUrl();
  const res = NextResponse.redirect(url);
  res.cookies.set("desk_oauth", `${state}.${verifier}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.appUrl.startsWith("https://"),
    path: "/api/auth/google",
    maxAge: 600,
  });
  return res;
}
