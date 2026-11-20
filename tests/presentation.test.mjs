import {test} from "node:test";
import assert from "node:assert/strict";
import {formatSize,statusLabel} from "../src/presentation.ts";
test("escala binaria legible, incluidos cero y límites",()=>{
  assert.equal(formatSize(0),"0 B");
  assert.equal(formatSize(1024),"1 KiB");
  assert.equal(formatSize(1024*1536),"1.5 MiB");
});
test("estados recuperables tienen etiquetas distintas",()=>{
  assert.deepEqual(["pending","ready","error"].map(statusLabel),["Pendiente","Carpeta preparada","Requiere atención"]);
});
