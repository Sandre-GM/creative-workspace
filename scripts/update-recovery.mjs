import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile, copyFile, rm, stat } from "node:fs/promises";
import { createServer } from "node:https";
import { Transform } from "node:stream";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { certificates } from "./update-acceptance.mjs";

// Solo construye y sirve. La instalación requiere una cuenta de ensayo y acción manual.
const root = resolve(import.meta.dirname, "..");
const target = join(root, "src-tauri", "target");
const cli = join(root, "node_modules/@tauri-apps/cli/tauri.js");
const git = (...args) => execFileSync("git", args, { cwd: root });
const tag = "v0.5.0";
if (git("rev-parse", tag + "^{commit}").toString().trim() !== "aa3155136cc71559fc6ec499fcd2f4167ad2c732") throw Error("MVP inesperado");
await mkdir(target, { recursive: true });
const stage = await mkdtemp(join(target, "cw-d4-"));
const temp = await mkdtemp(join(tmpdir(), "cw-d4-keys-"));
const id = "org.creativeworkspace.recovery-" + stage.slice(-6).toLowerCase();
const binary = "CW-Recovery-" + stage.slice(-6);
const product = binary;
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^TAURI_|^CARGO_TARGET_DIR$/i.test(key)));
env.CARGO_TARGET_DIR = target;
env.PATH = join(root, "node_modules/.bin") + ";" + process.env.PATH;
async function run(cwd, args, signing = {}, quiet = false) {
  const child = spawn(process.execPath, [cli, ...args], { cwd, env: { ...env, ...signing }, stdio: quiet ? "ignore" : "inherit", windowsHide: true });
  if ((await once(child, "exit"))[0]) throw Error("Falló Tauri " + args[0]);
}
async function patch(file, edits) {
  let source = (await readFile(file, "utf8")).replaceAll("\r\n", "\n");
  for (const [from, to] of edits) {
    if (!source.includes(from)) throw Error("Revisar el ensayo en " + file + " para " + from);
    source = source.replaceAll(from, to);
  }
  await writeFile(file, source);
}
const asset = "cw-update-acceptance-x64-setup.exe";
let server, latest;
try {
  console.log({ stage, id, binary });
  const tls = await certificates(temp);
  const key = join(temp, "test.key");
  await run(root, ["signer", "generate", "--ci", "-w", key], {}, true);
  const pubkey = await readFile(key + ".pub", "utf8");
  server = createServer(tls, (req, res) => {
    console.log(req.method, req.url);
    if (!latest || req.method !== "GET") return res.writeHead(503).end();
    if (req.url === "/latest.json") return res.writeHead(200, {"Content-Type":"application/json"}).end(JSON.stringify(latest.manifest));
    if (req.url !== "/" + asset) return res.writeHead(404).end();
    res.writeHead(200, {"Content-Length": latest.size, "Content-Type":"application/octet-stream"});
    const stream = createReadStream(latest.file);
    const limiter = new Transform({ transform(chunk, _, done) { setTimeout(done, 45, null, chunk); } });
    stream.on("error", () => res.destroy()).pipe(limiter).pipe(res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "https://127.0.0.1:" + server.address().port;
  for (const version of ["0.5.0", "91.0.0", "91.0.1"]) {
    const old = version === "0.5.0";
    const dir = join(stage, old ? "mvp" : "next");
    const native = join(dir, "src-tauri");
    if (version !== "91.0.1") {
      const paths = ["src", "public", "src-tauri/src", "src-tauri/sql", "src-tauri/icons", "src-tauri/capabilities",
        "src-tauri/build.rs", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock", "src-tauri/tauri.conf.json",
        "index.html", "vite.config.ts", "tsconfig.json", "package.json", "package-lock.json"];
      const files = git(...(old ? ["ls-tree", "-r", "--name-only", tag] : ["ls-files", "--cached"]), "--", ...paths).toString().trim().split(/\r?\n/);
      if (!old) files.push("src/Settings.tsx", "src/BrandLogo.tsx", "src/vite-env.d.ts",
        "assets/branding/logo-horizontal.svg", "assets/branding/vertical_logo.svg", "assets/branding/symbol.svg",
        "src-tauri/src/update_guard.rs", "src-tauri/src/updates.rs");
      for (const name of new Set(files)) {
        const dest = join(dir, name);
        await mkdir(dirname(dest), {recursive:true});
        if (old) await writeFile(dest, git("show", tag + ":" + name));
        else await copyFile(join(root, name), dest);
      }
      const identity = ["org.creativeworkspace.update-acceptance", id];
      // Evitar la reutilización de build.rs de otra identidad en la caché de Cargo.
      for (const name of ["Cargo.toml", "Cargo.lock"]) {
        await patch(join(native, name), [['name = "creative-workspace"', 'name = "cw-trial-' + id.slice(-6) + (old ? '-old"' : '-next"')]]);
      }
      const exe = ["CreativeWorkspace-Actualizacion-Prueba", binary];
      await patch(join(native, "build.rs"), old ? [["org.creativeworkspace.app", id]] : [identity, exe]);
      await mkdir(join(native, "windows"));
      const template = join(native, "windows/installer.nsi");
      await copyFile(join(root, "src-tauri/windows/installer.nsi"), template);
      await patch(template, [identity, exe, ["org.creativeworkspace.app", "invalid.disabled"]]);
      if (!old) {
        await patch(join(native, "src/main.rs"), [
          ['cfg!(any(feature = "laboratory", feature = "update-acceptance"))', 'cfg!(feature = "laboratory")'],
          ['!cfg!(feature = "update-acceptance") && !existing', '!existing'],
          ['if cfg!(feature = "update-acceptance") {\n            None\n        } else if migrate_previous', 'if migrate_previous']
        ]);
        await patch(join(native, "src/updates.rs"), [identity, exe,
          ['let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?;', 'let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("Operativo");'],
          ['let local = base.parent()', 'let local = base.parent().and_then(|p| p.parent())']]);
      }
    }
    const config = JSON.parse(await readFile(join(root, "src-tauri/update-acceptance.conf.json")));
    Object.assign(config, {identifier:id, mainBinaryName:binary, productName:product, version});
    config.app.windows[0].title = binary;
    if (!old) {
      config.bundle.createUpdaterArtifacts = true;
      config.plugins = { updater: { pubkey, endpoints:[origin + "/latest.json"], testCaPem:tls.ca, requireSignedVersion:true } };
    }
    if (version === "91.0.1") {
      // Punto de interrupción reproducible únicamente en esta copia de NSIS.
      const line = '  File "${MAINBINARYSRCPATH}"';
      await patch(join(native, "windows/installer.nsi"), [[line,
        '  IfFileExists "$INSTDIR\\d4-abort" 0 +2\n  Abort\n' + line +
        '\n  IfFileExists "$INSTDIR\\d4-pause" 0 +2\n  Sleep 90000']]);
    }
    const overlay = join(dir, "trial.json");
    await writeFile(overlay, JSON.stringify(config));
    await run(dir, ["build", "--target", "x86_64-pc-windows-msvc", "--config", overlay, "--features", old ? "distribution" : "update-acceptance", "--", "--locked"],
      old ? {} : {TAURI_SIGNING_PRIVATE_KEY:key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD:""});
    const file = join(target, "x86_64-pc-windows-msvc/release/bundle/nsis", product + "_" + version + "_x64-setup.exe");
    console.log(version, file, (await stat(file)).size);
    if (version === "91.0.1") latest = { file, size:(await stat(file)).size, manifest:{version, notes:"Ensayo D.4",
      platforms:{"windows-x86_64":{url:origin + "/" + asset, signature:await readFile(file + ".sig","utf8")}}}};
  }
  console.log("D.4 HTTPS listo. Pulsa Intro para terminar.");
  await new Promise(done => { process.once("SIGINT", done); process.stdin.once("data", done); });
  process.stdin.pause();
} finally {
  server?.closeAllConnections();
  server?.close();
  await rm(temp, { recursive:true, force:true });
}
