import { NextResponse } from "next/server";
import { DEMO_ADDRESS } from "@/lib/mail/demo-data";
import { randomToken } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { AppError } from "@/lib/server/errors";
import { checkSameOrigin, errorResponse, rateLimit } from "@/lib/server/http";
import { createSession } from "@/lib/server/session";

const MAX_SAMPLES = 500;

export async function POST(req: Request) {
  try {
    checkSameOrigin(req);
    if (!env.demoEnabled) throw new AppError("The demo mailbox is turned off.", 404);
    rateLimit("demo", 30);
    const id = `demo-${randomToken(16)}`;
    db().prepare("DELETE FROM users WHERE kind = 'demo' AND created_at < ?").run(Date.now() - 7 * 86_400_000);
    // Nobody signs in to get one of these, so their number has to be capped.
    db()
      .prepare(
        "DELETE FROM users WHERE kind = 'demo' AND id NOT IN (SELECT id FROM users WHERE kind = 'demo' ORDER BY created_at DESC LIMIT ?)",
      )
      .run(MAX_SAMPLES - 1);
    db().prepare("INSERT INTO users (id, email, kind, created_at) VALUES (?, ?, 'demo', ?)").run(id, DEMO_ADDRESS, Date.now());
    const res = NextResponse.json({ ok: true });
    const session = createSession(id);
    res.cookies.set(session.name, session.value, session.options);
    return res;
  } catch (error) {
    return errorResponse(error);
  }
}
