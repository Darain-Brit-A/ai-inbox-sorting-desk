export const env = {
  get appUrl() {
    // Render provides its own public address, so none has to be configured there.
    return (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  get googleClientId() {
    return process.env.GOOGLE_CLIENT_ID || "";
  },
  get googleClientSecret() {
    return process.env.GOOGLE_CLIENT_SECRET || "";
  },
  get encryptionKey() {
    return process.env.TOKEN_ENCRYPTION_KEY || "";
  },
  get anthropicApiKey() {
    return process.env.ANTHROPIC_API_KEY || "";
  },
  /** Sample-mailbox visitors sign in without an account, so they use Claude only if the owner says so. */
  claudeFor(demo: boolean) {
    return Boolean(this.anthropicApiKey) && (!demo || process.env.DEMO_AI === "true");
  },
  get anthropicModel() {
    return process.env.ANTHROPIC_MODEL || "claude-opus-5-6";
  },
  get databasePath() {
    return process.env.DATABASE_PATH || "./data/desk.db";
  },
  get googleConfigured() {
    return Boolean(this.googleClientId && this.googleClientSecret && this.encryptionKey);
  },
  get demoEnabled() {
    if (process.env.DEMO_MODE) return process.env.DEMO_MODE === "true";
    return !this.googleConfigured && process.env.NODE_ENV !== "production";
  },
};
