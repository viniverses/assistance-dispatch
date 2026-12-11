import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettierConfig from "eslint-config-prettier";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import tseslint from "typescript-eslint";

export const importSortConfig = {
  plugins: {
    "simple-import-sort": simpleImportSort,
  },
  rules: {
    "simple-import-sort/imports": [
      "error",
      {
        groups: [
          // Side effect imports
          ["^\\u0000"],
          // Node.js builtins
          ["^node:"],
          // React, Next.js, and external packages
          ["^react", "^next", "^@?\\w"],
          // Workspace packages (@dispatch/*)
          ["^@dispatch/"],
          // App path aliases (@/*)
          ["^@/"],
          // Relative imports
          ["^\\.\\.(?!/?$)", "^\\.\\./?$", "^\\./(?=.*/)(?!/?$)", "^\\.(?!/?$)", "^\\./?$"],
          // Style imports
          ["^.+\\.css$"],
        ],
      },
    ],
    "simple-import-sort/exports": "error",
  },
};

export const baseConfig = defineConfig([
  globalIgnores(["dist/**", "build/**", "node_modules/**", ".turbo/**"]),
  js.configs.recommended,
  ...tseslint.configs.recommended,
  importSortConfig,
  prettierConfig,
]);

export default baseConfig;
