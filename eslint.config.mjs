import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "data/**", "brag-output*/**"] },
  ...next,
  ...ts,
  { rules: { "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }] } },
  // Signing in or out deliberately does a full page load to drop all client state.
  { rules: { "@next/next/no-location-assign-relative-destination": "off" } },
];

export default config;
