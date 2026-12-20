// ESLint flat config for the CareSync backend.
// Type-aware linting is intentionally NOT enabled (no `project` service) so
// `npm run lint` stays fast and never fails on files outside `src/`.
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "coverage/**"] },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    files: ["**/*.ts"],
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      // `_`-prefixed names are deliberate (unused Express params, placeholders).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      // Backend logs go through src/shared/logger.ts, not bare console calls.
      "no-console": "off",
      // Express 5 handlers legitimately need `any` at the error boundary.
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
);
