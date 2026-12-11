import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettierConfig from "eslint-config-prettier";

import { importSortConfig } from "./base.mjs";

export const nextConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  importSortConfig,
  prettierConfig,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/maplibre-gl-*.mjs"]),
]);

export default nextConfig;
