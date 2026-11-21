import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Policy = { finished:boolean; keep_local:boolean; protected:boolean; review_cleanup:boolean };
type Revision = {id:number;title:string;created:string;folder:string|null;scope:number|null;accessible:boolean};
type Delivery = {id:number;revision:number|null;date:string;medium:string;url:string|null;notes:string;verified_at:string|null;verification:string|null};
type Detail = {policy:Policy;original:string|null;accessible:boolean;revisions:Revision[];deliveries:Delivery[]};

function localDay() {
  const today=new Date();
  return [today.getFullYear(),String(today.getMonth()+1).padStart(2,"0"),String(today.getDate()).padStart(2,"0")].join("-");
}

export function JobDetail({client,job}:{client:number;job:number}) {
  const [data,setData]=useState<Detail|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [date,setDate]=useState(localDay);
  const [medium,setMedium]=useState("Entrega directa");
  const [url,setUrl]=useState("");
  const [notes,setNotes]=useState("");
  const [revision,setRevision]=useState("");
  const [token,setToken]=useState(()=>crypto.randomUUID());
  const [title,setTitle]=useState("");
  const [choose,setChoose]=useState(false);
  const [confirm,setConfirm]=useState<number|null>(null);
  const [evidence,setEvidence]=useState("");
  const load=()=>invoke<Detail>("job_detail",{client,job}).then(setData);
  useEffect(()=>{load().catch(e=>setError(String(e)));},[client,job]);
  async function act(task:()=>Promise<unknown>) {
    setBusy(true);setError("");
    try { await task(); await load(); }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function command(name:string,args:Record<string,unknown>={}) {
    return invoke(name,{client,job,...args});
  }
  const labels:Record<keyof Policy,string>={
    finished:"Trabajo finalizado",keep_local:"Conservar archivos locales",
    protected:"Proteger carpeta",review_cleanup:"Revisar para futura limpieza"
  };
  return <section className="sheet"><h3>Ficha del encargo</h3>
    {error&&<p className="error" role="alert">{error}</p>}
    {data?<fieldset disabled={busy}>
    <p>{data.original ? <>Ruta histórica · <code>{data.original}</code></> : "Encargo sin carpeta original registrada."}</p>
    {data.original&&!data.accessible&&<p role="status">No hay copia local accesible en la ruta registrada.</p>}
    <div className="actions">{data.accessible&&<button onClick={()=>void act(()=>command("open_job"))}>Abrir carpeta original</button>}
    <button className="secondary" onClick={()=>void act(async()=>{})}>Actualizar disponibilidad</button></div>
    <h4>Estado y conservación</h4>
    {(Object.keys(labels) as (keyof Policy)[]).map(key=><label key={key}><input type="checkbox" checked={data.policy[key]}
      onChange={e=>void act(()=>command("set_policy",{field:key,value:e.target.checked}))}/> {labels[key]}</label>)}
    <h4>Revisiones</h4>
    {data.revisions.map(r=><div key={r.id}><strong>{r.title}</strong> · #{r.id}{r.scope?" · Scope #"+r.scope:""} · {new Date(r.created).toLocaleDateString("es-MX")}
      <p className="path">{r.folder??"Usa la ruta original cuando está disponible."}</p>
      {r.folder&&!r.accessible&&<p>No hay copia local accesible en la ruta de esta revisión.</p>}
      {r.accessible&&<button className="secondary" onClick={()=>void act(()=>command("open_revision",{id:r.id}))}>Abrir carpeta de revisión</button>}</div>)}
    <form onSubmit={e=>{e.preventDefault();void act(async()=>{
      const id=await command("add_revision",{title,choose});if(id){setTitle("");setChoose(false);setRevision(String(id));}
    });}}>
    <label>Nueva revisión<input required maxLength={240} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label><input type="checkbox" checked={choose} onChange={e=>setChoose(e.target.checked)}/> Vincular una carpeta existente de este cliente</label>
    <button>Registrar revisión</button></form>
    <h4>Entregas <span>({data.deliveries.length})</span></h4>
    {data.deliveries.map(d=><article key={d.id}><strong>Entrega #{d.id} · {d.medium}</strong><p>{d.date} · {d.revision?"Revisión #"+d.revision+" · "+data.revisions.find(r=>r.id===d.revision)?.title:"Encargo original"}</p>
      {d.notes&&<p>{d.notes}</p>}
      {d.url&&<div><p className="path">{d.url}</p><button className="secondary" onClick={()=>void act(()=>command("open_delivery",{id:d.id}))}>Abrir enlace de entrega</button></div>}
      <p>{d.verified_at?"Verificada manualmente · "+ new Date(d.verified_at).toLocaleString("es-MX"):"Entrega realizada · pendiente de verificación manual"}</p>
      {d.verification&&<p>{d.verification}</p>}
      {!d.verified_at&&(confirm===d.id?<form onSubmit={e=>{e.preventDefault();void act(async()=>{await command("verify_delivery",{id:d.id,note:evidence});setConfirm(null);setEvidence("");});}}>
        <label>Materiales que comprobaste (opcional)<textarea maxLength={2000} value={evidence} onChange={e=>setEvidence(e.target.value)}/></label>
        <p>Confirma que los materiales acordados están disponibles en el destino de esta entrega.</p>
        <button>Confirmar disponibilidad</button> <button type="button" className="secondary" onClick={()=>setConfirm(null)}>Cancelar</button></form>:
        <button className="secondary" onClick={()=>{setConfirm(d.id);setEvidence("");}}>Verificar manualmente</button>)}</article>)}
    <form onSubmit={e=>{e.preventDefault();void act(async()=>{await command("record_delivery",{input:{
      revision:revision?Number(revision):null,date,medium,url:url.trim()||null,notes,token
    }});setToken(crypto.randomUUID());setNotes("");setUrl("");});}}>
    <h4>Registrar entrega</h4><label>Trabajo entregado<select value={revision} onChange={e=>setRevision(e.target.value)}>
    <option value="">Encargo original</option>{data.revisions.map(r=><option key={r.id} value={r.id}>{r.title} · #{r.id}</option>)}</select></label>
    <label>Fecha de entrega<input required type="date" max={localDay()} value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label>Medio<select value={medium} onChange={e=>setMedium(e.target.value)}>{["Entrega directa","Dropbox","Google Drive","Correo","Otro"].map(m=><option key={m}>{m}</option>)}</select></label>
    <label>Enlace HTTPS (opcional)<input type="url" value={url} maxLength={8192} onChange={e=>setUrl(e.target.value)}/></label>
    <label>Observaciones (opcional)<textarea value={notes} maxLength={4000} onChange={e=>setNotes(e.target.value)}/></label><button>Registrar entrega</button></form>
    </fieldset>:<p>Cargando ficha…</p>}</section>;
}
