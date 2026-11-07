import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-local/**", // local screenshot builds (scripts/screenshots.mjs)
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".claude/**", // agent worktrees (each is checked on its own)
  ]),
]);

export default eslintConfig;
