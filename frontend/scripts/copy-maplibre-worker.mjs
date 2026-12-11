import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const targetAppDir = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
const maplibreDistDir = path.join(
  path.dirname(require.resolve("maplibre-gl/package.json")),
  "dist",
);
const publicDir = path.join(targetAppDir, "public");

mkdirSync(publicDir, { recursive: true });

for (const fileName of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  copyFileSync(path.join(maplibreDistDir, fileName), path.join(publicDir, fileName));
}
