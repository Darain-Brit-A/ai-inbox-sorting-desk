import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { createSession } from "@/lib/server/session";

afterEach(() => vi.unstubAllEnvs());

describe("public address", () => {
  it("marks the session cookie Secure on a host that only provides its own address", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://desk.onrender.com");
    db().prepare("INSERT INTO users (id, email, kind, created_at) VALUES ('c', 'c@x.com', 'demo', 0)").run();
    expect(createSession("c").options.secure).toBe(true);
  });


  it("prefers APP_URL, then the host's own address, then localhost", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    expect(env.appUrl).toBe("http://localhost:3000");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://desk.onrender.com/");
    expect(env.appUrl).toBe("https://desk.onrender.com");
    vi.stubEnv("APP_URL", "https://mail.example");
    expect(env.appUrl).toBe("https://mail.example");
  });
});
