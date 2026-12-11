import { defineConfig, globalIgnores } from "eslint/config";

import baseConfig from "@dispatch/config/eslint/base";

export default defineConfig([
  ...baseConfig,
  // Vendored mapcn registry component (maintained via shadcn CLI)
  globalIgnores(["src/components/map.tsx"]),
]);
