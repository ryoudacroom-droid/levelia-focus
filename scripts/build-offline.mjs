import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

// Only public shell assets belong here. Models have their own bounded cache.
const assets = readdirSync("out", { recursive: true })
  .map(file => file.replaceAll("\\", "/"))
  .filter(file => /\.(js|css|webp|woff2|svg|wasm|png|ico)$/.test(file) && file !== "sw.js")
  .sort();
const files = Object.fromEntries(["index.html", ...assets].map(file => [
  file === "index.html" ? "/" : "/" + file,
  "sha256-" + createHash("sha256").update(readFileSync("out/" + file)).digest("base64"),
]));
const worker = readFileSync("scripts/offline-worker.js", "utf8");
const manifest = JSON.stringify(files);
const version = createHash("sha256").update(worker).update(manifest).digest("hex").slice(0, 20);
writeFileSync("out/sw.js", `const version = "levelia-shell-${version}", files = ${manifest};\n${worker}`);
