/*
 * Costruisce l'estensione del Carrello (estensione/): `npm run estensione`. Escono due cartelle da caricare a mano:
 *   estensione/dist/chrome   Chrome, Opera, Edge, Brave
 *   estensione/dist/firefox  Firefox
 * Quella di Chrome si copia anche in src-tauri/estensione/, da cui la prende l'installer (tauri.conf.json, `resources`).
 * Niente codice remoto: tutto ciò che serve (font compresi) finisce nella cartella.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "estensione/src");
const dist = path.join(root, "estensione/dist");

// stessi tipi stretti dell'app
execFileSync(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "-p", path.join(root, "estensione/tsconfig.json")], { stdio: "inherit" });

const common = { root: src, configFile: false, publicDir: false, logLevel: "warn", envFile: false };
const chrome = path.join(dist, "chrome");
rmSync(dist, { recursive: true, force: true });

await build({
  ...common,
  plugins: [react()],
  base: "./",
  build: {
    outDir: chrome,
    target: "es2023",
    modulePreload: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: { finestra: path.join(src, "finestra/index.html"), sfondo: path.join(src, "sfondo.ts") },
      output: { entryFileNames: "[name].js", chunkFileNames: "parti/[name].js", assetFileNames: "risorse/[name][extname]" },
    },
  },
});
// lo script che entra nella pagina deve essere un file solo, senza import
await build({
  ...common,
  build: { outDir: chrome, emptyOutDir: false, target: "es2023", lib: { entry: path.join(src, "lettura/pagina.ts"), formats: ["iife"], name: "carrelloPagina", fileName: () => "pagina.js" } },
});

cpSync(path.join(root, "estensione/icone"), path.join(chrome, "icone"), { recursive: true });
const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const manifest = { ...JSON.parse(readFileSync(path.join(root, "estensione/manifest.json"), "utf8")), version };

const firefox = path.join(dist, "firefox");
mkdirSync(firefox, { recursive: true });
cpSync(chrome, firefox, { recursive: true });
writeFileSync(path.join(chrome, "manifest.json"), JSON.stringify(manifest, null, 2));

// Firefox: niente `key`, sfondo come script, permessi senza porta (le porte lì non sono ammesse)
const { key: _key, minimum_chrome_version: _min, ...shared } = manifest;
writeFileSync(
  path.join(firefox, "manifest.json"),
  JSON.stringify(
    {
      ...shared,
      background: { scripts: ["sfondo.js"], type: "module" },
      host_permissions: ["http://127.0.0.1/*"],
      browser_specific_settings: { gecko: { id: "carrello@personaldashboard", strict_min_version: "128.0" } },
    },
    null,
    2
  )
);
// la copia per l'installer: via tutto tranne il segnaposto, che sta nel repository
const installer = path.join(root, "src-tauri/estensione");
for (const name of readdirSync(installer)) if (name !== "LEGGIMI.txt") rmSync(path.join(installer, name), { recursive: true, force: true });
cpSync(chrome, installer, { recursive: true });
console.log(`Estensione ${version} pronta in estensione/dist/chrome e estensione/dist/firefox`);
