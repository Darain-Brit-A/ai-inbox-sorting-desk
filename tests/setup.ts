process.env.DATABASE_PATH = ":memory:";
process.env.APP_URL = "http://localhost:3000";
process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";
process.env.DEMO_MODE = "true";
delete process.env.ANTHROPIC_API_KEY;
