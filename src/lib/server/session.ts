import { env } from "./env";
import { cookies } from "next/headers";
import { randomToken, sha256 } from "./crypto";
import { db } from "./db";
import { AppError } from "./errors";

export const SESSION_COOKIE = "desk_session";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface User {
  id: string;
  email: string;
  kind: "google" | "demo";
}

export function createSession(userId: string) {
  const token = randomToken();
  db().prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db()
    .prepare("INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .run(sha256(token), userId, Date.now() + TTL_MS);
  return {
    name: SESSION_COOKIE,
    value: token,
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: env.appUrl.startsWith("https://"),
      path: "/",
      maxAge: TTL_MS / 1000,
    },
  };
}

export function userForToken(token: string | undefined): User | null {
  if (!token) return null;
  const row = db()
    .prepare(
      `SELECT u.id, u.email, u.kind FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id_hash = ? AND s.expires_at > ?`,
    )
    .get(sha256(token), Date.now()) as unknown as User | undefined;
  return row ? { id: row.id, email: row.email, kind: row.kind } : null;
}

export async function currentUser(): Promise<User | null> {
  return userForToken((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new AppError("Sign in to continue.", 401, "unauthenticated");
  return user;
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) db().prepare("DELETE FROM sessions WHERE id_hash = ?").run(sha256(token));
  jar.delete(SESSION_COOKIE);
}
