import { build } from "vite";
import { copyFileSync, cpSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

await build({
  configFile: false,
  root: resolve(root, "src/sidepanel"),
  base: "./",
  publicDir: false,
  logLevel: "warn",
  build: {
    outDir: dist,
    emptyOutDir: false,
    sourcemap: false,
    rollupOptions: {
      input: resolve(root, "src/sidepanel/index.html"),
      output: {
        entryFileNames: "sidepanel.js",
        assetFileNames: "[name][extname]",
      },
    },
  },
});

const emittedHtml = resolve(dist, "index.html");
if (existsSync(emittedHtml)) {
  renameSync(emittedHtml, resolve(dist, "sidepanel.html"));
}

async function buildIife(entry, fileName, globalName) {
  await build({
    configFile: false,
    publicDir: false,
    logLevel: "warn",
    build: {
      outDir: dist,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(root, entry),
        name: globalName,
        formats: ["iife"],
        fileName: () => fileName,
      },
    },
  });
}

await buildIife("src/background/service-worker.ts", "background.js", "EngajeBackground");
await buildIife("src/content/content-script.ts", "content.js", "EngajeContent");
await buildIife("src/content/github-star-script.ts", "github-star.js", "EngajeGithubStar");

copyFileSync(resolve(root, "manifest.json"), resolve(dist, "manifest.json"));
cpSync(resolve(root, "public/icons"), resolve(dist, "icons"), { recursive: true });
cpSync(resolve(root, "public/fonts"), resolve(dist, "fonts"), { recursive: true });
cpSync(resolve(root, "public/assets"), resolve(dist, "assets"), { recursive: true });
copyFileSync(resolve(root, "src/sidepanel/tokens.css"), resolve(dist, "tokens.css"));
copyFileSync(resolve(root, "src/sidepanel/styles.css"), resolve(dist, "styles.css"));

console.log("Built unpacked extension in dist/");
