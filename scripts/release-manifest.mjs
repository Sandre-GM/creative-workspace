import { createHash, createPublicKey, verify } from "node:crypto";
import { constants, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const releases = "https://github.com/Sandre-GM/creative-workspace/releases";
export const stableEndpoint = releases + "/latest/download/latest.json";
const number = "(?:0|[1-9][0-9]*)";
const stable = new RegExp("^" + [number,number,number].join("\\.") + "$");
const lines = value => Buffer.from(value, "base64").toString("utf8").trimEnd().split(/\r?\n/);

export function checkSignature(bytes, name, version, pubkey, signature) {
  const key = Buffer.from(lines(pubkey)[1], "base64");
  const [, data, comment, global] = lines(signature);
  const packet = Buffer.from(data, "base64");
  if (key.length !== 42 || key.toString("ascii", 0, 2) !== "Ed" || packet.length !== 74 ||
      packet.toString("ascii", 0, 2) !== "ED" || !packet.subarray(2,10).equals(key.subarray(2,10))) throw Error("Clave o formato incompatible");
  const publicKey = createPublicKey({ type:"spki", format:"der", key:Buffer.concat([
    Buffer.from("302a300506032b6570032100", "hex"), key.subarray(10)
  ]) });
  const raw = packet.subarray(10);
  const metadata = comment.slice("trusted comment: ".length);
  if (!/^trusted comment: timestamp:[0-9]+\tfile:/.test(comment) ||
      metadata.split("\t").slice(1).join("\t") !== "file:" + name + "\tversion:" + version ||
      !verify(null, createHash("blake2b512").update(bytes).digest(), publicKey, raw) ||
      !verify(null, Buffer.concat([raw, Buffer.from(metadata)]), publicKey, Buffer.from(global, "base64"))) {
    throw Error("Firma, nombre o versión incorrectos");
  }
}

export function manifest(version, tag, file, signature, notes, date) {
  if (!stable.test(version) || tag !== "v" + version || file !== "Creative Workspace_" + version + "_x64-setup.exe" ||
      !signature.trim() || !notes.trim() || new Date(date).toISOString() !== date) throw Error("Candidato estable inválido");
  return { version, notes:notes.trim(), pub_date:date, platforms:{ "windows-x86_64":{
    url: releases + "/download/" + tag + "/" + file.replaceAll(" ", "-"), signature:signature.trim()
  } } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [tag, path, publicKey, notesPath, output] = process.argv.slice(2);
  const read = file => readFileSync(file, "utf8");
  const { version } = JSON.parse(read("src-tauri/tauri.conf.json"));
  if (version !== JSON.parse(read("package.json")).version ||
      version !== read("src-tauri/Cargo.toml").match(/^version = "([^"]+)"/m)?.[1]) throw Error("Versiones desalineadas");
  const signature = read(path + ".sig");
  const bytes = readFileSync(path);
  checkSignature(bytes, basename(path), version, read(publicKey), signature);
  const result = manifest(version, tag, basename(path), signature, read(notesPath), new Date().toISOString());
  const asset = join(dirname(output), basename(result.platforms["windows-x86_64"].url));
  copyFileSync(path, asset, constants.COPYFILE_EXCL);
  copyFileSync(path + ".sig", asset + ".sig", constants.COPYFILE_EXCL);
  checkSignature(readFileSync(asset), basename(path), version, read(publicKey), read(asset + ".sig"));
  writeFileSync(output, JSON.stringify(result, null, 2) + "\n", { flag:"wx" });
  console.log("SHA-256", createHash("sha256").update(bytes).digest("hex"), basename(path));
}
