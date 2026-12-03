import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

// Use the same manifests and source archives as the locked Windows build.
const target = "x86_64-pc-windows-msvc";
const metadata = JSON.parse(execFileSync("cargo", [
  "metadata", "--locked", "--format-version", "1", "--filter-platform", target,
  "--features", "custom-protocol,distribution", "--manifest-path", "src-tauri/Cargo.toml",
], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }));
const notices = new Map();
const index = [];
function collect(name, license, root, extra = []) {
  const names = readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^(licen[cs]e|copying|notice|copyright)([.\-_]|$)/i.test(entry.name))
    .map(entry => entry.name);
  const refs = [];
  for (const file of new Set([...names, ...extra])) {
    const text = readFileSync(join(root, file), "utf8").trim();
    if (!notices.has(text)) notices.set(text, notices.size + 1);
    refs.push(notices.get(text));
  }
  index.push([name, license, refs.map(n => "[" + n + "]").join(" ")].filter(Boolean).join(" · "));
}
for (const pkg of metadata.packages.filter(p => p.source)) {
  collect(pkg.name + " " + pkg.version, pkg.license, dirname(pkg.manifest_path),
    pkg.license_file ? [pkg.license_file] : []);
}
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (path && (!pkg.dev || path === "node_modules/tailwindcss") && existsSync(path)) {
    collect(path.slice("node_modules/".length) + " " + pkg.version, pkg.license, path);
  }
}
const output = "src-tauri/target/notices";
mkdirSync(output, { recursive: true });
writeFileSync(join(output, "third-party.txt"), [
  "Creative Workspace · Componentes de la compilación Windows x64", ...index.sort(),
  "WebView2 Evergreen · Microsoft · https://developer.microsoft.com/microsoft-edge/webview2/",
  "WebView2 SDK 1.0.3800.47 · Microsoft-WebView2-SDK.txt · Microsoft-WebView2-NOTICE.txt",
  "webview2-com, webview2-com-sys, webview2-com-macros · WebView2-Rust-MIT.txt",
  "alloc-stdlib · Alloc-stdlib-BSD.txt",
  "selectors · Servo-MPL.txt · Source: https://crates.io/crates/selectors/0.38.0",
  "NSIS 3.13 · NSIS.txt · nsis-tauri-utils 0.5.3 · NSIS-Tauri-MIT.txt",
  ...Array.from(notices, ([text, n]) => "\n[" + n + "]\n" + text),
].join("\n") + "\n");
