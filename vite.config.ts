import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, Plugin } from "vite";

// The build's version (package.json), the commit it's built from (GitHub Actions gives it; locally it's asked of
// git) and the day, shown in Settings (src/lib/version.ts)
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
function commit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "local";
  }
}

// What the published page may load and talk to, and nothing else: its own code, the sheet, the two routing services,
// the map tiles and the fonts. A new service has to be added here. Styles set by the map and the animations are
// inline, so those are allowed. Only in the build: the dev server needs inline code of its own
const CONTENT_POLICY = {
  "default-src": "'none'",
  "script-src": "'self'",
  "style-src": "'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src": "'self' data: https://fonts.gstatic.com",
  "img-src": "'self' data: blob: https://*.tile.openstreetmap.org https://server.arcgisonline.com",
  "connect-src":
    "'self' https://docs.google.com https://*.googleusercontent.com https://api.openrouteservice.org https://router.project-osrm.org",
  "base-uri": "'none'",
  "form-action": "'none'",
};
const contentPolicy: Plugin = {
  name: "content-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: Object.entries(CONTENT_POLICY)
          .map(([what, from]) => `${what} ${from}`)
          .join("; "),
      },
      injectTo: "head-prepend",
    },
  ],
};

export default defineConfig({
  plugins: [react(), tailwindcss(), contentPolicy],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
    __APP_BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
});
