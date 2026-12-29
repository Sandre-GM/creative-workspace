import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { stableEndpoint } from "./release-manifest.mjs";

// This build only consumes the public half. Signing is a separate owner action.
const pubkey = readFileSync("src-tauri/stable.pub", "utf8").trim();
const lines = Buffer.from(pubkey, "base64").toString("utf8").trimEnd().split(/\r?\n/);
const packet = Buffer.from(lines[1] ?? "", "base64");
if (lines.length !== 2 || !lines[0].startsWith("untrusted comment:") ||
    packet.length !== 42 || packet.toString("ascii", 0, 2) !== "Ed" ||
    packet.subarray(10).every(byte => byte === 0)) {
  throw Error("Se requiere la clave pública Tauri aprobada.");
}
const config = JSON.parse(readFileSync("src-tauri/app.conf.json", "utf8"));
config.build.beforeBuildCommand = "npm run build && node scripts/distribution-notices.mjs --stable";
config.bundle.windows.webviewInstallMode = { type: "skip" };
config.plugins = {
  updater: {
    endpoints: [stableEndpoint], pubkey, requireSignedVersion: true,
    windows: { installMode: "passive" },
  },
};
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^TAURI_|^RUSTFLAGS$/i.test(name)));
env.CARGO_ENCODED_RUSTFLAGS = [
  "--remap-path-prefix=" + homedir() + "=/build/user",
  "--remap-path-prefix=" + resolve(".") + "=/build/effic",
].join("\x1f");
const result = spawnSync(process.execPath, [
  "node_modules/@tauri-apps/cli/tauri.js", "build", "--target", "x86_64-pc-windows-msvc",
  "--config", JSON.stringify(config), "--features", "stable-updater", "--", "--locked",
], { env, stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
