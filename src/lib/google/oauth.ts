import { decrypt, encrypt, randomToken, sha256 } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { AppError } from "@/lib/server/errors";

/**
 * gmail.modify is the narrowest single scope covering read, label, archive,
 * star and draft creation. It cannot permanently delete mail.
 */
export const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/gmail.modify"];

export const redirectUri = () => `${env.appUrl}/api/auth/google/callback`;

export function buildAuthUrl() {
  const state = randomToken(24);
  const verifier = randomToken(48);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    state,
    code_challenge: sha256(verifier),
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
  }).toString();
  return { url: url.toString(), state, verifier };
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      ...params,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    if (error === "invalid_grant") {
      throw new AppError("Google sign-in expired or was revoked. Connect Gmail again.", 401, "reauth");
    }
    throw new AppError("Google sign-in is unavailable right now. Try again shortly.", 502, "oauth");
  }
  return res.json();
}

export async function exchangeCode(code: string, verifier: string): Promise<{ tokens: Tokens; email: string; sub: string }> {
  const data = await tokenRequest({
    code,
    code_verifier: verifier,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(),
  });
  // Google lets people untick individual scopes on the consent screen.
  if (!data.scope?.split(" ").includes("https://www.googleapis.com/auth/gmail.modify")) {
    throw new AppError("Gmail access was not granted.", 403, "scope");
  }
  if (!data.refresh_token) throw new AppError("Google did not return a refresh token.", 502, "oauth");
  const profile = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${data.access_token}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!profile.ok) throw new AppError("Could not read your Google profile.", 502, "oauth");
  const { sub, email, email_verified } = (await profile.json()) as { sub?: string; email?: string; email_verified?: boolean };
  if (!sub || !email || !email_verified) throw new AppError("Google account email is not verified.", 403, "oauth");
  return {
    email,
    sub,
    tokens: {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    },
  };
}

export function storeTokens(userId: string, tokens: Tokens) {
  db().prepare("UPDATE users SET tokens = ? WHERE id = ?").run(encrypt(JSON.stringify(tokens)), userId);
}

function loadTokens(userId: string): Tokens {
  const row = db().prepare("SELECT tokens FROM users WHERE id = ?").get(userId) as unknown as
    | { tokens: string | null }
    | undefined;
  if (!row?.tokens) throw new AppError("Connect Gmail to continue.", 401, "reauth");
  return JSON.parse(decrypt(row.tokens));
}

export async function accessToken(userId: string): Promise<string> {
  const tokens = loadTokens(userId);
  if (tokens.expiresAt > Date.now() + 60_000) return tokens.accessToken;
  const data = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refreshToken });
  const next = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? tokens.refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  storeTokens(userId, next);
  return next.accessToken;
}

export async function revokeAndForget(userId: string) {
  try {
    const { refreshToken } = loadTokens(userId);
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Revocation is best effort; local data is removed regardless.
  }
  db().prepare("DELETE FROM users WHERE id = ?").run(userId);
}
