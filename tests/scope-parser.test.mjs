import { test } from "node:test";
import assert from "node:assert/strict";
import { manualItem,parseScope } from "../src/scopeParser.ts";
test("prioridades por bloque y por línea, viñetas y CRLF",()=>{
 const rows=parseScope("Prioridad 2:\r\n • Diseño editorial\r\n1. P1 — Portada\r\n- Fotos");
 assert.deepEqual(rows.map(r=>[r.title,r.priority]),[["Diseño editorial",2],["Portada",1],["Fotos",2]]);
});
test("sugiere ajuste independiente y deja la elección de identidad al usuario",()=>{
 const [r]=parseScope("P3: Ajustes de ilustración");
 assert.deepEqual(r,{title:"Ajustes de ilustración",priority:3,kind:"adjustment",folder:true,job:null});
});
test("manual, texto libre, líneas vacías y títulos numéricos",()=>{
 assert.deepEqual(parseScope("  \n "),[]);
 assert.deepEqual(parseScope("3D: Mañana ☕"),[{...manualItem(),title:"3D: Mañana ☕"}]);
});

test("convierte prioridades explícitas de un responsable genérico",()=>{
 const [r]=parseScope("Equipo editorial — Prioridad alta: Cartel");
 assert.equal(r.priority,1); assert.equal(r.title,"Cartel");
});
