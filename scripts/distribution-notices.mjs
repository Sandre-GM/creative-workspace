import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";

// Use the same manifests and source archives as the locked Windows build.
const target = "x86_64-pc-windows-msvc";
const metadata = JSON.parse(execFileSync("cargo", [
  "metadata", "--locked", "--format-version", "1", "--filter-platform", target,
  "--features", process.argv.includes("--stable") ? "custom-protocol,stable-updater" : "custom-protocol,distribution", "--manifest-path", "src-tauri/Cargo.toml",
], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }));
const notices = new Map();
const index = [];
const output = "src-tauri/target/notices";
const sources = [];
const cargoLock = readFileSync("src-tauri/Cargo.lock", "utf8").split("[[package]]");
function includeMplSource(pkg) {
  const root = dirname(pkg.manifest_path);
  const archive = `${pkg.name}-${pkg.version}.crate`;
  const cache = dirname(root).replace(/([\\/])src([\\/])([^\\/]+)$/, "$1cache$2$3");
  const bytes = readFileSync(join(cache, archive));
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const locked = cargoLock.some(entry => entry.includes(`name = "${pkg.name}"`) &&
    entry.includes(`version = "${pkg.version}"`) && entry.includes(`checksum = "${checksum}"`));
  if (!locked) throw Error("Fuente MPL distinta del lockfile: " + archive);
  mkdirSync(join(output, "mpl"), { recursive: true });
  writeFileSync(join(output, "mpl", archive), bytes);
  sources.push(`MPL 2.0 · mpl/${archive} · SHA-256 ${checksum} · https://crates.io/crates/${pkg.name}/${pkg.version}`);
}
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
  if (pkg.license?.includes("MPL-2.0")) includeMplSource(pkg);
  collect(pkg.name + " " + pkg.version, pkg.license, dirname(pkg.manifest_path),
    pkg.license_file ? [pkg.license_file] : []);
}
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (path && (!pkg.dev || path === "node_modules/tailwindcss") && existsSync(path)) {
    collect(path.slice("node_modules/".length) + " " + pkg.version, pkg.license, path);
  }
}
mkdirSync(output, { recursive: true });
writeFileSync(join(output, "third-party.txt"), [
  "Effic Work · Creative Workspace · Componentes de la compilación Windows x64", ...index.sort(),
  "Identidad visual de Effic Work · Mauricio",
  "Fuentes MPL 2.0 incluidas junto a este aviso en mpl/ (archivos tar.gz sin modificar).",
  ...sources.sort(),
  "WebView2 Evergreen · Microsoft · https://developer.microsoft.com/microsoft-edge/webview2/",
  "WebView2 SDK 1.0.3800.47 · Microsoft-WebView2-SDK.txt · Microsoft-WebView2-NOTICE.txt",
  "webview2-com, webview2-com-sys, webview2-com-macros · WebView2-Rust-MIT.txt",
  "alloc-stdlib · Alloc-stdlib-BSD.txt",
  ...metadata.packages.filter(pkg => pkg.name === "tauri-plugin").map(pkg =>
    `tauri-plugin ${pkg.version} · herramienta de compilación · https://crates.io/crates/tauri-plugin/${pkg.version}`),
  "selectors · Servo-MPL.txt · Source: https://crates.io/crates/selectors/0.38.0",
  "NSIS 3.13 · NSIS.txt · nsis-tauri-utils 0.5.3 · NSIS-Tauri-MIT.txt",
  ...Array.from(notices, ([text, n]) => "\n[" + n + "]\n" + text),
].join("\n") + "\n");
