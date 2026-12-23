import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "@/lib/server/env";

afterEach(() => vi.unstubAllEnvs());

describe("public address", () => {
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
