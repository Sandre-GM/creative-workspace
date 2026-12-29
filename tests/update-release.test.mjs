import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { manifest, stableEndpoint, checkSignature } from "../scripts/release-manifest.mjs";

const name = "Creative Workspace_1.2.3_x64-setup.exe";
const date = "2026-12-15T00:00:00.000Z";
const notes = "Ensayo de compatibilidad";
const candidate = ["1.2.3","v1.2.3",name,"firma de prueba",notes,date];
test("El canal estable vincula etiqueta, plataforma, URL y firma", () => {
  const data = manifest(...candidate);
  assert.equal(stableEndpoint, "https://github.com/Sandre-GM/creative-workspace/releases/latest/download/latest.json");
  assert.deepEqual(data.platforms, { "windows-x86_64": {
    url: "https://github.com/Sandre-GM/creative-workspace/releases/download/v1.2.3/Creative-Workspace_1.2.3_x64-setup.exe",
    signature: candidate[3]
  } });
  assert.equal(data.notes, notes);
  assert.equal(data.pub_date, date);
});
test("Se rechazan preliminares, versiones ambiguas, otra etiqueta, destino o notas vacías", () => {
  for (const v of ["1.2.3-beta.1", "1.2.3+test", "01.2.3", "1.2"]) {
    assert.throws(() => manifest(v,"v"+v,name.replace("1.2.3",v),"sig",notes,date));
  }
  for (const [index, value] of [[1,"v1.2.2"],[2,name.replace("x64","arm64")],[2,"otro.exe"],[3,""],[4," "],[5,"ayer"]]) {
    assert.throws(() => manifest(...candidate.with(index,value)));
  }
});
test("La firma del ensayo cubre bytes, versión y nombre", () => {
  const {publicKey,privateKey} = generateKeyPairSync("ed25519");
  const key = publicKey.export({type:"spki",format:"der"}).subarray(-32);
  const bytes = Buffer.from("paquete ficticio");
  const raw = sign(null,createHash("blake2b512").update(bytes).digest(),privateKey);
  const metadata = "timestamp:123\tfile:" + name + "\tversion:1.2.3";
  const global = sign(null,Buffer.concat([raw,Buffer.from(metadata)]),privateKey);
  const packet = (type,data) => Buffer.concat([Buffer.from(type),Buffer.alloc(8),data]).toString("base64");
  const encode = text => Buffer.from(text).toString("base64");
  const pub = encode("untrusted comment: prueba\n"+packet("Ed",key));
  const sig = encode(["untrusted comment: prueba",packet("ED",raw),"trusted comment: "+metadata,global.toString("base64")].join("\n"));
  const valid = [bytes,name,"1.2.3",pub,sig];
  checkSignature(...valid);
  for (const [index,value] of [[0,Buffer.from("otro")],[1,"otro.exe"],[2,"1.2.4"],[3,"otra"],[4,"rota"]]) {
    assert.throws(() => checkSignature(...valid.with(index,value)));
  }
});
test("La distribución conserva la identidad, NSIS por usuario y el servicio inactivo", () => {
  const config = file => JSON.parse(readFileSync(new URL("../src-tauri/"+file,import.meta.url)));
  const app = config("app.conf.json");
  const base = config("tauri.conf.json");
  assert.equal(app.identifier,"org.creativeworkspace.app");
  assert.equal(app.mainBinaryName,"CreativeWorkspace");
  assert.equal(base.bundle.windows.nsis.installMode,"currentUser");
  assert.deepEqual(base.bundle.targets,["nsis"]);
  for (const input of [app,base,config("update-acceptance.conf.json")]) assert.equal(input.plugins?.updater,undefined);
  const workflow = readFileSync(new URL("../.github/workflows/windows-preview.yml",import.meta.url),"utf8");
  assert.match(workflow,/on:\s+workflow_dispatch:/);
  assert.match(workflow,/permissions:\s+contents: read/);
  assert.doesNotMatch(workflow,/secrets\.|: write|push:|pull_request:|upload-artifact|gh release|action-gh-release/i);
});

test("El flujo estable exige main, SHA y entorno protegido y deja la firma fuera del runner", () => {
  const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const workflow = read(".github/workflows/windows-stable.yml");
  assert.match(workflow, /on:\s+workflow_dispatch:/);
  assert.match(workflow, /github.ref == 'refs\/heads\/main' && inputs.revision == github.sha/);
  assert.match(workflow, /environment: firma-estable/);
  assert.match(workflow, /permissions:\s+contents: read/);
  assert.doesNotMatch(workflow, /secrets\.|: write|push:|pull_request:|signer sign|gh release|TAURI_SIGNING/i);
  assert.ok(read("src-tauri/build.rs").includes(stableEndpoint));
  const stableBuild = read("scripts/stable-build.mjs");
  assert.match(stableBuild, /requireSignedVersion: true/);
  assert.match(stableBuild, /config\.bundle\.windows\.webviewInstallMode = \{ type: "skip" \}/);
  const installer = read("src-tauri/windows/installer.nsi");
  assert.match(installer, /Function \.onInit\s+!if "[^"]+" == "skip"\s+Call RequireWebView2/);
  assert.match(installer, /!if "[^"]+" != "skip"\s+Section WebView2/);
});

test("El CLI Tauri firma una muestra temporal y genera el conjunto sin sobrescribir", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { execFileSync } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "cw-d4-preview-"));
  try {
    const version = JSON.parse(readFileSync("package.json")).version;
    const file = join(dir, "Creative Workspace_" + version + "_x64-setup.exe");
    const key = join(dir, "test.key");
    const out = join(dir, "latest.json");
    const note = join(dir, "notes.md");
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^TAURI_/i.test(k)));
    const run = (...args) => execFileSync(process.execPath, args, { stdio:"ignore", env });
    const cli = "node_modules/@tauri-apps/cli/tauri.js";
    writeFileSync(file, "Muestra sintética sin código ejecutable");
    writeFileSync(note, notes);
    run(cli, "signer", "generate", "--ci", "-w", key);
    run(cli, "signer", "sign", "-f", key, "-p", "", "--app-version", version, file);
    const build = () => run("scripts/release-manifest.mjs", "v"+version, file, key+".pub", note, out);
    build();
    const data = JSON.parse(readFileSync(out)).platforms["windows-x86_64"];
    const asset = join(dir, new URL(data.url).pathname.split("/").at(-1));
    assert.deepEqual(readFileSync(asset), readFileSync(file));
    assert.equal(readFileSync(asset + ".sig","utf8").trim(),data.signature);
    assert.throws(build);
  } finally {
    rmSync(dir, {recursive:true, force:true});
  }
});
