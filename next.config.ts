import type { NextConfig } from "next";

// Static export: the same files run on the web, as an installed web app (Phase 5),
// and inside the desktop app (Phase 6). Do not add server-only features here.
// BASE_PATH is set when the app lives in a subfolder, such as a GitHub Pages project site.
const basePath = process.env.BASE_PATH ?? "";
const config: NextConfig = { output: "export", basePath, env: { NEXT_PUBLIC_BASE_PATH: basePath }, devIndicators: false, turbopack: { root: import.meta.dirname } };
export default config;
