import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const sql = name => readFileSync(new URL("../src-tauri/sql/"+name,import.meta.url),"utf8");
const register = "INSERT INTO jobs(client_id,day,name,status) VALUES (?,?,?,'pending')";
const schema = sql("schema.sql");
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(),"cw-fiction-"));
  const path = join(dir,"test.sqlite3");
  const db = new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  db.exec(schema);
  db.exec(sql("v2.sql"));
  db.exec("INSERT INTO clients(name,root) VALUES ('Estudio Bruma','Demo A'), ('Taller Lumen','Demo B')");
  return {db,path};
}
test("altas homónimas tienen identidad propia en distintos días y clientes",t=>{
  const {db}=setup(t);
  for(const params of [[1,"11-20-26","Cartel"],[1,"11-20-26","CARTEL"],[2,"11-20-26","Cartel"],[1,"11-21-26","Cartel"]])db.prepare(register).run(...params);
  assert.equal(db.prepare("SELECT count(*) AS n FROM jobs").get().n,4);
});
test("dos clientes no pueden compartir raíz",t=>{
  const {db}=setup(t);
  assert.throws(()=>db.prepare("INSERT INTO clients(name,root) VALUES (?,?)").run("Otro","demo a"),/UNIQUE/);
});
test("el esquema 0.2 protege referencias y estados",t=>{
  const {db}=setup(t);
  assert.throws(()=>db.prepare(register).run(888,"11-20-26","Portada"),/FOREIGN KEY/);
  db.prepare(register).run(1,"11-20-26","Portada");
  assert.throws(()=>db.exec("UPDATE jobs SET status='unknown'"),/CHECK/);
  assert.throws(()=>db.exec("DELETE FROM clients WHERE id=1"),/FOREIGN KEY/);
});
test("un segundo proceso recupera pendientes y fallos después del cierre del escritor",t=>{
  const {path}=setup(t);
  const run = (script,...args)=>{
    const p=spawnSync(process.execPath,["--input-type=module","-e",script,path,...args],{encoding:"utf8"});
    assert.equal(p.status,0,p.stderr);return p.stdout.trim();
  };
  const open = 'import {DatabaseSync} from "node:sqlite"; const db=new DatabaseSync(process.argv[1]);';
  run(open+'db.prepare(process.argv[2]).run(1,"11-20-26","Cartel"); db.prepare(process.argv[2]).run(2,"11-20-26","Portada"); db.prepare("UPDATE jobs SET status=?,detail=? WHERE id=2").run("error","Colisión ficticia"); db.close();',register);
  const rows=JSON.parse(run(open+'console.log(JSON.stringify(db.prepare("SELECT name,status,detail FROM jobs ORDER BY id").all())); db.close();'));
  assert.deepEqual(rows,[{name:"Cartel",status:"pending",detail:""},{name:"Portada",status:"error",detail:"Colisión ficticia"}]);
});
