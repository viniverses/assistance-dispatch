import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const maplibreDistDir = path.join(
  path.dirname(require.resolve("maplibre-gl/package.json")),
  "dist",
);
const publicDir = path.join(rootDir, "public");

mkdirSync(publicDir, { recursive: true });

for (const fileName of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  copyFileSync(
    path.join(maplibreDistDir, fileName),
    path.join(publicDir, fileName),
  );
}
