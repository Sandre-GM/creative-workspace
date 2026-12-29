import { mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:https";
import { once } from "node:events";
import { basename, dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";

const root = resolve(import.meta.dirname, "..");
const cli = join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");
const asset = "cw-update-acceptance-x64-setup.exe";
const versions = ["90.0.0", "90.0.1"];
const testEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^TAURI_(?:SIGN(?:ING|_PRIVATE)|PRIVATE_KEY|CONFIG)|^CARGO_TARGET_DIR$/i.test(key)));

function openssl(cwd, args) {
  const result = spawnSync("openssl", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw Error(`OpenSSL no pudo crear el certificado temporal de prueba (${args[0]}). ${result.error?.message ?? result.stderr?.split(/\r?\n/).filter(Boolean).at(-1) ?? ""}`);
}

export async function certificates(dir) {
  await writeFile(join(dir, "req.cnf"), "[req]\ndistinguished_name=dn\n[dn]\n");
  await writeFile(join(dir, "leaf.cnf"),
    "subjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n");
  openssl(dir, ["req", "-config", "req.cnf", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=CW D3 Test CA", "-keyout", "ca.key", "-out", "ca.pem", "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign"]);
  openssl(dir, ["req", "-config", "req.cnf", "-new", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=127.0.0.1", "-keyout", "server.key", "-out", "server.csr"]);
  openssl(dir, ["x509", "-req", "-in", "server.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-days", "1", "-extfile", "leaf.cnf", "-out", "server.pem"]);
  return { ca: await readFile(join(dir, "ca.pem"), "utf8"), key: await readFile(join(dir, "server.key")), cert: await readFile(join(dir, "server.pem")) };
}

async function run(args, env = testEnv, capture = false) {
  const child = spawn(process.execPath, [cli, ...args], { cwd: root, env, stdio: capture ? "ignore" : "inherit", windowsHide: true });
  const [status] = await once(child, "exit");
  if (status !== 0) throw Error(`Falló Tauri ${args[0]}.`);
}

if (process.argv[2] === "--https-fixture") {
  const dir = await realpath(process.argv[3]);
  if (dirname(dir).toLowerCase() !== (await realpath(tmpdir())).toLowerCase() || !basename(dir).startsWith("cw-updater-test-")) {
    throw Error("Se esperaba el temporal ficticio del ensayo Rust.");
  }
  const tls = await certificates(dir);
  const file = join(dir, "cw-updater-lab-x64-setup.exe");
  const signature = await readFile(`${file}.sig`, "utf8");
  const length = (await stat(file)).size;
  const server = createServer(tls, (request, response) => {
    const origin = `https://127.0.0.1:${server.address().port}`;
    if (["/latest.json", "/interrupted.json", "/invalid-signature.json"].includes(request.url)) {
      const path = request.url === "/interrupted.json" ? "/cut.exe" : `/${asset}`;
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ version: "0.1.1", notes: "Muestra ficticia de D.2",
        platforms: { "windows-x86_64": { url: `${origin}${path}`, signature: request.url === "/invalid-signature.json" ? "INVALID" : signature } } }));
    } else if (request.url === "/cut.exe") {
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": length });
      response.write(Buffer.alloc(1024), () => setTimeout(() => response.destroy(), 20));
    } else if (request.url === `/${asset}`) {
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": length });
      createReadStream(file).on("error", () => response.destroy()).pipe(response);
    } else response.writeHead(404).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  console.log(`https://127.0.0.1:${server.address().port}/latest.json`);
  process.stdin.resume();
  process.stdin.once("end", () => { server.closeAllConnections(); server.close(); });
} else if (process.argv.includes("--serve")) {
  const temp = await mkdtemp(join(tmpdir(), "cw-d3-acceptance-"));
  let server;
  try {
    const tls = await certificates(temp);
    const key = join(temp, "updater-test.key");
    await run(["signer", "generate", "--ci", "-w", key], testEnv, true);
    const pubkey = await readFile(`${key}.pub`, "utf8");
    let latest;
    server = createServer(tls, (request, response) => {
      console.log(`HTTPS loopback: ${request.method} ${request.url}`);
      if (!latest || request.method !== "GET") { response.writeHead(503).end(); return; }
      if (request.url === "/latest.json") {
        response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(latest.manifest));
      } else if (request.url === `/${asset}`) {
        response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": latest.length });
        createReadStream(latest.file).on("error", () => response.destroy()).pipe(response);
      } else response.writeHead(404).end();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = `https://127.0.0.1:${server.address().port}`;
    const overlay = JSON.parse(await readFile(join(root, "src-tauri", "update-acceptance.conf.json"), "utf8"));
    const env = { ...testEnv, TAURI_SIGNING_PRIVATE_KEY: key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "" };
    overlay.bundle.createUpdaterArtifacts = true;
    overlay.plugins = { updater: { pubkey, endpoints: [`${origin}/latest.json`], testCaPem: tls.ca, requireSignedVersion: true } };
    const bundle = join(root, "src-tauri", "target", "x86_64-pc-windows-msvc", "release", "bundle", "nsis");
    let initial;
    for (const version of versions) {
      overlay.version = version;
      const config = join(temp, "acceptance.json");
      await writeFile(config, JSON.stringify(overlay));
      await run(["build", "--target", "x86_64-pc-windows-msvc", "--config", config, "--features", "update-acceptance", "--", "--locked"], env);
      const name = (await readdir(bundle)).find(name => name.startsWith(`Creative Workspace Actualizacion Prueba_${version}_x64-setup`) && name.endsWith(".exe"));
      if (!name) throw Error("Falta el instalador aislado esperado.");
      const file = join(bundle, name);
      if (!initial) { initial = file; continue; }
      latest = { file, length: (await stat(file)).size, manifest: { version, notes: "Muestra ficticia de actualización D.3.",
        platforms: { "windows-x86_64": { url: `${origin}/${asset}`, signature: await readFile(`${file}.sig`, "utf8") } } } };
    }
    console.log(`Instalador inicial de prueba: ${initial}\nPulsa Ctrl+C al terminar para retirar las claves temporales y detener el servicio.`);
    await new Promise(resolve => {
      process.once("SIGINT", resolve);
      if (!process.stdin.isTTY) process.stdin.once("data", resolve);
    });
  } finally {
    server?.closeAllConnections();
    server?.close();
    const resolved = await realpath(temp);
    if (dirname(resolved).toLowerCase() === (await realpath(tmpdir())).toLowerCase() && basename(resolved).startsWith("cw-d3-acceptance-")) {
      await rm(resolved, { recursive: true, force: true });
    }
  }
}
