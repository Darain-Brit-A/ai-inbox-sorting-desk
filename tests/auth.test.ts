import { afterEach, describe, expect, it, vi } from "vitest";
import { accessToken, buildAuthUrl, exchangeCode, revokeAndForget, SCOPES, storeTokens } from "@/lib/google/oauth";
import { decrypt, encrypt, sha256 } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { createSession, userForToken } from "@/lib/server/session";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const addUser = (id: string) =>
  db().prepare("INSERT INTO users (id, email, kind, created_at) VALUES (?, ?, 'google', 0)").run(id, `${id}@example.com`);

afterEach(() => vi.unstubAllGlobals());

describe("token encryption", () => {
  it("round-trips without storing plaintext", () => {
    const sealed = encrypt("refresh-token-value");
    expect(sealed).not.toContain("refresh-token-value");
    expect(decrypt(sealed)).toBe("refresh-token-value");
  });
  it("rejects tampered data", () => {
    const [iv, tag, data] = encrypt("secret").split(".");
    const flipped = Buffer.from(data, "base64url");
    flipped[0] ^= 1;
    expect(() => decrypt([iv, tag, flipped.toString("base64url")].join("."))).toThrow();
  });
});

describe("Google OAuth", () => {
  it("asks for the minimum scopes with state and PKCE", () => {
    const { url, state, verifier } = buildAuthUrl();
    const p = new URL(url).searchParams;
    expect(p.get("scope")).toBe(SCOPES.join(" "));
    expect(p.get("scope")).not.toContain("https://mail.google.com/");
    expect(p.get("state")).toBe(state);
    expect(p.get("code_challenge")).toBe(sha256(verifier));
    expect(p.get("code_challenge_method")).toBe("S256");
    expect(p.get("redirect_uri")).toBe("http://localhost:3000/api/auth/google/callback");
  });

  it("refuses a grant that left out Gmail access", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: "openid email" })));
    await expect(exchangeCode("code", "verifier")).rejects.toMatchObject({ code: "scope" });
  });

  it("returns tokens and the verified address", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: SCOPES.join(" ") }))
      .mockResolvedValueOnce(json({ sub: "123", email: "me@example.com", email_verified: true }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await exchangeCode("code", "verifier");
    expect(out.email).toBe("me@example.com");
    expect(String(fetchMock.mock.calls[0][1].body)).toContain("code_verifier=verifier");
  });

  it("refreshes an expired access token and keeps the refresh token", async () => {
    addUser("u-refresh");
    storeTokens("u-refresh", { accessToken: "old", refreshToken: "keep", expiresAt: 0 });
    vi.stubGlobal("fetch", vi.fn(async () => json({ access_token: "new", expires_in: 3600 })));
    expect(await accessToken("u-refresh")).toBe("new");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("should use the cached token"); }));
    expect(await accessToken("u-refresh")).toBe("new");
  });

  it("asks the person to reconnect when refresh is rejected", async () => {
    addUser("u-revoked");
    storeTokens("u-revoked", { accessToken: "old", refreshToken: "gone", expiresAt: 0 });
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "invalid_grant" }, 400)));
    await expect(accessToken("u-revoked")).rejects.toMatchObject({ status: 401, code: "reauth" });
  });

  it("disconnect erases the account even if revocation fails", async () => {
    addUser("u-bye");
    storeTokens("u-bye", { accessToken: "a", refreshToken: "r", expiresAt: 0 });
    createSession("u-bye");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    await revokeAndForget("u-bye");
    expect(db().prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = 'u-bye'").get()).toMatchObject({ n: 0 });
  });
});

describe("sessions", () => {
  it("stores only a hash and ignores unknown or expired tokens", () => {
    addUser("u-session");
    const { value, options } = createSession("u-session");
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax" });
    expect(userForToken(value)?.id).toBe("u-session");
    expect(userForToken("nope")).toBeNull();
    expect(db().prepare("SELECT id_hash FROM sessions WHERE user_id = 'u-session'").get()).toEqual({ id_hash: sha256(value) });
    db().prepare("UPDATE sessions SET expires_at = 0 WHERE user_id = 'u-session'").run();
    expect(userForToken(value)).toBeNull();
  });
});
